import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, isReadOnlySql } from './guard-prod.mjs';

const lookup = (repo, n) => ({ '100': 'main', '200': 'staging' })[String(n)] ?? (() => { throw new Error('nf'); })();
const opts = (branch = 'feature/x') => ({ env: {}, lookup, branchOf: () => branch });
const bash = (command, branch) => decide({ tool_name: 'Bash', tool_input: { command } }, opts(branch));
const mcp = (tool_name, tool_input) => decide({ tool_name, tool_input }, opts());

test('本番DB・本番デプロイの npm scripts を止める', () => {
  for (const c of ['npm run db:push:prod', 'npm run deploy:prod', 'npm run functions:deploy:prod', 'npx supabase db push --linked', 'npm run db:reset'])
    assert.ok(bash(c), c);
});

test('staging 向けの作業と読み取りは通す', () => {
  for (const c of ['npm run verify:done', 'npm run db:push:staging', 'npm run db:status:prod', 'git push -u origin fix/issue-1', 'git push origin HEAD', 'gh api repos/nagayoshi0923/mmq_yoyaq/pulls/200/merge -X PUT -f merge_method=squash', 'gh pr merge 200 --squash'])
    assert.equal(bash(c), null, c);
});

test('本番プロジェクトへの直接操作を止める', () => {
  assert.ok(bash('supabase functions deploy foo --project-ref cznpcewciwywcqcxktba'));
  assert.ok(bash('psql "postgresql://postgres:x@db.cznpcewciwywcqcxktba.supabase.co:5432/postgres" -c "select 1"'));
  assert.ok(bash('security find-generic-password -s supabase-db-prod -a postgres -w'));
  assert.ok(bash('vercel deploy --prod'));
});

test('main への push・マージと staging への force push を止める', () => {
  assert.ok(bash('git push origin HEAD:main'));
  assert.ok(bash('git push origin staging:refs/heads/main'));
  assert.ok(bash('git push', 'main'));
  assert.ok(bash('git push origin HEAD', 'main'));
  assert.ok(bash('git push --force origin staging'));
  assert.ok(bash('git push origin +staging'));
  assert.ok(bash('git fetch && git push origin main'));
  assert.ok(bash('gh pr merge 100 --squash'));
  assert.ok(bash('gh pr merge --squash'));
  assert.ok(bash('gh api repos/nagayoshi0923/mmq_yoyaq/pulls/100/merge -X PUT'));
  assert.ok(bash('gh api repos/nagayoshi0923/mmq_yoyaq/pulls/999/merge -X PUT'), '取り込み先を確かめられないときは止める');
  assert.ok(bash('gh api -X PATCH repos/nagayoshi0923/mmq_yoyaq/git/refs/heads/main -f sha=abc'));
});

test('MCP: 本番 Supabase への変更を止め、読み取りの SELECT は通す', () => {
  const prod = { project_id: 'cznpcewciwywcqcxktba' };
  assert.ok(mcp('mcp__Supabase__apply_migration', { ...prod, name: 'x', query: 'alter table a add b int' }));
  assert.ok(mcp('mcp__supabase__deploy_edge_function', { ...prod, name: 'f' }));
  assert.ok(mcp('mcp__Supabase__execute_sql', { ...prod, query: 'delete from reservations' }));
  assert.ok(mcp('mcp__Supabase__execute_sql', { ...prod, query: 'with d as (delete from a returning *) select * from d' }));
  assert.equal(mcp('mcp__Supabase__execute_sql', { ...prod, query: 'select comment, created_at from reviews limit 5' }), null);
  assert.equal(mcp('mcp__Supabase__apply_migration', { project_id: 'lavutzztfqbdndjiwluc', name: 'x', query: 'alter table a add b int' }), null);
});

test('MCP: main へのマージ・書き込みを止める', () => {
  assert.ok(mcp('mcp__GitHub_MCP__merge_pull_request', { owner: 'nagayoshi0923', repo: 'mmq_yoyaq', pullNumber: 100 }));
  assert.equal(mcp('mcp__GitHub_MCP__merge_pull_request', { owner: 'nagayoshi0923', repo: 'mmq_yoyaq', pullNumber: 200 }), null);
  assert.ok(mcp('mcp__github__push_files', { branch: 'main', files: [] }));
  assert.ok(mcp('mcp__github__update_pull_request', { pullNumber: 5, base: 'main' }));
});

test('YOYAQ_ALLOW_PROD=1 で起動したときだけ通す', () => {
  const p = { tool_name: 'Bash', tool_input: { command: 'npm run db:push:prod' } };
  assert.ok(decide(p, { env: {} }));
  assert.equal(decide(p, { env: { YOYAQ_ALLOW_PROD: '1' } }), null);
});

test('読み取り専用 SQL の判定', () => {
  assert.equal(isReadOnlySql('-- note\nselect 1'), true);
  assert.equal(isReadOnlySql('select * into t2 from t'), false);
  assert.equal(isReadOnlySql("select set_config('a','b',false)"), false);
  assert.equal(isReadOnlySql('update a set b=1'), false);
});
