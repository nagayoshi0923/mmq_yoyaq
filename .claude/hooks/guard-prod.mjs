#!/usr/bin/env node
// Claude Code PreToolUse hook: 本番に触る操作を止める。
// 止める対象: 本番DBへの書き込み・db:push:prod・本番Edge Functionデプロイ・
//             main への push / マージ・staging への force push・Vercel 本番デプロイ。
// 社長が本番作業を明示的に任せるときだけ、`YOYAQ_ALLOW_PROD=1 claude` で起動すると通る
// （コマンド内で変数を付けても効かない。hook は起動時の環境だけを見る）。
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PROD_REF = 'cznpcewciwywcqcxktba';
const DEFAULT_REPO = 'nagayoshi0923/mmq_yoyaq';
const PROTECTED = new Set(['main', 'master']);

const SQL_WRITE =
  /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|call|merge|vacuum|reindex|refresh|execute|notify|listen|into|set_config|setval|nextval|pg_terminate_backend|pg_cancel_backend|dblink\w*|lo_\w+)\b|\bcomment\s+on\b|\block\s+table\b/i;

function stripSqlComments(sql) {
  return sql.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ').trim();
}

export function isReadOnlySql(sql) {
  const s = stripSqlComments(String(sql ?? ''));
  if (!/^(select|with|explain|show|table|values)\b/i.test(s)) return false;
  return !SQL_WRITE.test(s);
}

// シェルの区切りで分けた各コマンドを返す
function segments(cmd) {
  return cmd.split(/&&|\|\||;|\||\n/).map((s) => s.trim()).filter(Boolean);
}

function currentBranch(cwd) {
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, encoding: 'utf8', timeout: 5000 }).trim();
  } catch {
    return '';
  }
}

export function defaultBaseLookup(repo, number) {
  return execFileSync('gh', ['api', `repos/${repo}/pulls/${number}`, '--jq', '.base.ref'], {
    encoding: 'utf8',
    timeout: 20000,
  }).trim();
}

function checkMergeBase(repo, number, lookup) {
  let base;
  try {
    base = lookup(repo, number);
  } catch {
    return `PR #${number} の取り込み先を確かめられなかったので止めました（main への取り込みは社長の明示指示が必要）。`;
  }
  if (PROTECTED.has(base)) return `PR #${number} は ${base} 向けです。main への取り込み（本番反映）は社長の明示指示が必要です。`;
  return null;
}

function checkGitPush(seg, cwd, branchOf) {
  if (!/^git\s+push\b/.test(seg)) return null;
  const args = seg.split(/\s+/).slice(2);
  if (args.some((a) => a === '--mirror' || a === '--all' || a === '--delete' || a === '-d'))
    return 'git push の --mirror / --all / --delete は止めています。';
  const force = args.some((a) => a === '-f' || a === '--force' || a.startsWith('--force-with-lease') || /^\+/.test(a));
  const refs = args.filter((a) => !a.startsWith('-'));
  const targets = refs.slice(1).map((r) => r.replace(/^\+/, '').split(':').pop().replace(/^refs\/heads\//, ''));
  if (targets.length === 0) {
    const b = branchOf(cwd);
    if (PROTECTED.has(b)) return `今のブランチが ${b} なので git push を止めました。`;
    if (force && b === 'staging') return 'staging への force push は止めています。';
    return null;
  }
  for (const t of targets) {
    const name = t === 'HEAD' ? branchOf(cwd) : t;
    if (PROTECTED.has(name)) return `${name} への push（本番反映）は社長の明示指示が必要です。`;
    if (force && name === 'staging') return 'staging への force push は止めています。';
  }
  return null;
}

export function checkBash(command, { cwd, branchOf = currentBranch, lookup = defaultBaseLookup } = {}) {
  const cmd = String(command ?? '');
  if (/\b(db:push:prod|deploy:prod|functions:deploy:prod)\b/.test(cmd))
    return '本番DB・本番 Edge Function への反映は社長の明示指示が必要です。';
  if (/supabase\s+db\s+(push|reset)\b[^\n;&|]*--linked/.test(cmd) || /\bdb:reset\b/.test(cmd))
    return '`--linked` の db push / db reset は本番に繋がるので禁止です（npm scripts を使う）。';
  if (/supabase-db-prod/.test(cmd)) return '本番DBのパスワードを取り出す操作は止めています。';
  if (cmd.includes(PROD_REF) && /(supabase\s+(db|functions|secrets|migration|storage|link)|psql\b|pg_dump\b|pg_restore\b)/.test(cmd))
    return '本番プロジェクト（cznpcewciwywcqcxktba）への直接操作は止めています。';
  if (/\bvercel\b[^\n;&|]*(--prod\b|\bpromote\b)/.test(cmd)) return 'Vercel の本番デプロイは止めています。';
  if (/git\/refs\/heads\/(main|master)\b/.test(cmd) && !/-X\s*GET\b/.test(cmd) && /-X\s*(PATCH|POST|PUT|DELETE)\b/.test(cmd))
    return 'GitHub API で main を書き換える操作は止めています。';
  if (/\/merges\b/.test(cmd) && /base=(main|master)\b/.test(cmd)) return 'main へのマージは社長の明示指示が必要です。';

  for (const seg of segments(cmd)) {
    const push = checkGitPush(seg, cwd, branchOf);
    if (push) return push;
    const ghMerge = seg.match(/^gh\s+pr\s+merge\b(.*)$/);
    if (ghMerge) {
      const n = ghMerge[1].match(/(?:^|\s)#?(\d+)(?:\s|$)/);
      if (!n) return '番号なしの gh pr merge は取り込み先を確かめられないので止めました。';
      const repo = (ghMerge[1].match(/(?:-R|--repo)\s+(\S+)/) || [])[1] || DEFAULT_REPO;
      const r = checkMergeBase(repo, n[1], lookup);
      if (r) return r;
    }
    const apiMerge = seg.match(/^gh\s+api\b.*?repos\/([^/\s]+\/[^/\s]+)\/pulls\/(\d+)\/merge\b/);
    if (apiMerge) {
      const r = checkMergeBase(apiMerge[1], apiMerge[2], lookup);
      if (r) return r;
    }
  }
  return null;
}

const SUPABASE_WRITE_TOOLS =
  /(apply_migration|deploy_edge_function|create_edge_function_secret|merge_branch|reset_branch|rebase_branch|delete_branch|create_branch|pause_project|restore_project)/i;

export function checkMcp(toolName, input = {}, { lookup = defaultBaseLookup } = {}) {
  const name = String(toolName ?? '');
  const raw = JSON.stringify(input ?? {});
  if (/supabase/i.test(name) && raw.includes(PROD_REF)) {
    if (SUPABASE_WRITE_TOOLS.test(name)) return '本番 Supabase への変更は社長の明示指示が必要です。';
    if (/execute_sql/i.test(name) && !isReadOnlySql(input.query))
      return '本番DBで読み取り以外の SQL は止めています（SELECT だけ通します）。';
  }
  if (/merge_pull_request/i.test(name)) {
    const repo = input.owner && input.repo ? `${input.owner}/${input.repo}` : DEFAULT_REPO;
    const n = input.pullNumber ?? input.pull_number ?? input.number;
    if (!n) return '番号なしのマージは取り込み先を確かめられないので止めました。';
    return checkMergeBase(repo, n, lookup);
  }
  if (/(push_files|create_or_update_file|delete_file)/i.test(name) && PROTECTED.has(String(input.branch ?? '')))
    return 'main へ直接書き込む操作は止めています。';
  if (/update_pull_request$/i.test(name) && PROTECTED.has(String(input.base ?? '')))
    return 'PR の取り込み先を main に変える操作は止めています。';
  return null;
}

export function decide(payload, opts = {}) {
  const env = opts.env ?? process.env;
  if (env.YOYAQ_ALLOW_PROD === '1') return null;
  const tool = payload?.tool_name ?? '';
  const input = payload?.tool_input ?? {};
  if (tool === 'Bash') return checkBash(input.command, { cwd: payload?.cwd, ...opts });
  if (tool.startsWith('mcp__')) return checkMcp(tool, input, opts);
  return null;
}

async function main() {
  let data = '';
  for await (const chunk of process.stdin) data += chunk;
  let payload;
  try {
    payload = JSON.parse(data || '{}');
  } catch {
    return; // 読めない入力では止めない（Claude Code 以外からの呼び出し）
  }
  const reason = decide(payload);
  if (reason) {
    process.stderr.write(
      `🛑 本番ガード: ${reason}\n本番作業は社長が明示的に任せたときだけ、社長自身が YOYAQ_ALLOW_PROD=1 で Claude Code を起動して行います。\n`,
    );
    process.exit(2);
  }
}

function isEntry() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? '');
  } catch {
    return false;
  }
}

if (isEntry()) main();
