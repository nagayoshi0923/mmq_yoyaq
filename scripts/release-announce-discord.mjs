#!/usr/bin/env node
// 本番（main）に出た変更を Discord に知らせる。
//
// 流れ:
//   1. 前回の本番デプロイから今回までに main へ入った PR を集める
//      （staging → main のまとめ PR は、中に入っている staging 側の PR に展開する）
//   2. 各 PR 本文の「## お知らせ」欄を読む
//        - 普通の文 … そのまま Discord に載せる文
//        - 「画面: /パス」 … 本番 https://mmq.game/パス をスマホ幅で撮って画像として付ける
//        - Markdown の画像 ![説明](URL) … その画像を付ける
//        - 「なし」だけ … 知らせない
//      欄が無い PR は、タイトルを整えた1行だけを載せる（chore/ci/docs/test/refactor/build は載せない）
//   3. 1 PR = 1 投稿で、間をあけて送る
//
// 送り先（どちらか。両方あれば Webhook を使う）:
//   DISCORD_RELEASE_WEBHOOK_URL               … チャンネルの Webhook URL
//   DISCORD_BOT_TOKEN + DISCORD_RELEASE_CHANNEL_ID … bot で送る
//
// 使い方:
//   node scripts/release-announce-discord.mjs --base <sha> --head <sha> [--dry-run] [--out <dir>]
//   node scripts/release-announce-discord.mjs --prs 1452,1449 [--dry-run]
//   GITHUB_TOKEN（または GH_TOKEN）が必要。--dry-run は送らずに <out> へ投稿内容と画像を書き出す。

import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

export const SITE_ORIGIN = 'https://mmq.game'
const REPO = process.env.GITHUB_REPOSITORY || 'nagayoshi0923/mmq_yoyaq'
const SKIP_TYPES = /^(chore|ci|docs|test|tests|refactor|build|style|revert)(\(|:|!)/i
const SKIP_LABELS = new Set(['お知らせなし', 'no-announce'])
const MAX_IMAGES = 4
const MAX_CONTENT = 1900

/** タイトルから【🛑待機中】・fix(xx): ・「（#1450）を本番へ反映」などを外す */
export function cleanTitle(title) {
  let t = String(title || '').trim()
  t = t.replace(/^(【[^】]*】\s*)+/, '')
  t = t.replace(/^[a-z]+(\([^)]*\))?!?:\s*/i, '')
  t = t.replace(/\s*[（(]#\d+[）)]\s*$/, '')
  t = t.replace(/(件)?[（(]#\d+(\s*[、,]\s*#\d+)*[）)]\s*を本番(へ|に)(反映|出す)?$/, '$1')
  t = t.replace(/を本番(へ|に)(反映)?$/, '')
  t = t.replace(/\s*[（(]#\d+[）)]/g, '')
  return t.trim()
}

/** PR 本文から「## お知らせ」欄を取り出す。欄が無ければ null */
export function parseNotice(body) {
  const text = String(body || '').replace(/\r\n/g, '\n')
  const m = text.match(/^##\s*お知らせ[^\n]*\n([\s\S]*?)(?=^##?\s|^---\s*$|(?![\s\S]))/m)
  if (!m) return null
  const lines = m[1].replace(/<!--[\s\S]*?-->/g, '').split('\n')
  const screens = []
  const images = []
  const textLines = []
  for (const raw of lines) {
    const line = raw.trim()
    const screen = line.match(/^[-*・]?\s*画面\s*[:：]\s*(\S+)(?:\s+(.+))?$/)
    if (screen) {
      const target = screen[1]
      const url = target.startsWith('http') ? target : SITE_ORIGIN + (target.startsWith('/') ? target : `/${target}`)
      if (url.startsWith(SITE_ORIGIN + '/')) screens.push({ url, label: screen[2]?.trim() || '' })
      continue
    }
    let rest = line
    for (const img of line.matchAll(/!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)/g)) {
      images.push({ url: img[2], label: img[1] })
      rest = rest.replace(img[0], '')
    }
    for (const img of line.matchAll(/<img[^>]*src="(https:\/\/[^"]+)"[^>]*>/g)) {
      images.push({ url: img[1], label: '' })
      rest = rest.replace(img[0], '')
    }
    rest = rest.trim()
    if (rest || (!line && textLines.length)) textLines.push(rest)
  }
  const notice = textLines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  const none = /^(なし|無し|-|ー)$/.test(notice) && !screens.length && !images.length
  return { text: none ? '' : notice, screens, images, skip: none }
}

/** 1 つの PR を投稿の形にする。載せないなら null */
export function buildAnnouncement(pr) {
  const labels = (pr.labels || []).map((l) => (typeof l === 'string' ? l : l.name))
  if (labels.some((l) => SKIP_LABELS.has(l))) return null
  let notice = parseNotice(pr.body)
  if (notice?.skip) return null
  // 欄だけあって中身が空（テンプレートのまま）なら、欄が無いのと同じ扱い
  if (notice && !notice.text && !notice.screens.length && !notice.images.length) notice = null
  const rawTitle = String(pr.title || '').replace(/^(【[^】]*】\s*)+/, '')
  if (!notice && SKIP_TYPES.test(rawTitle)) return null
  const title = cleanTitle(pr.title)
  if (!title) return null
  return {
    number: pr.number,
    title,
    text: notice?.text || '',
    screens: (notice?.screens || []).slice(0, MAX_IMAGES),
    images: (notice?.images || []).slice(0, MAX_IMAGES),
  }
}

/** Discord に送る本文（2000字に収める） */
export function formatContent(a, { heading = '' } = {}) {
  const parts = []
  if (heading) parts.push(heading)
  parts.push(`**${a.title}**`)
  if (a.text) parts.push(a.text)
  let content = parts.join('\n')
  if (content.length > MAX_CONTENT) content = content.slice(0, MAX_CONTENT - 1) + '…'
  return content
}

export function jstStamp(date = new Date()) {
  const d = new Date(date.getTime() + 9 * 3600 * 1000)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}

/** staging → main のまとめ PR のコミットから、中身の PR 番号「(#123)」を拾う */
export function prNumbersFromCommitMessages(messages) {
  const nums = []
  for (const msg of messages) {
    const first = String(msg).split('\n')[0]
    for (const m of first.matchAll(/\(#(\d+)\)/g)) nums.push(Number(m[1]))
  }
  return [...new Set(nums)]
}

// ---------------- GitHub ----------------

function ghToken() {
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || ''
}

async function gh(pathname) {
  // 手元で試すとき: RELEASE_ANNOUNCE_GH_CLI=1 で gh コマンド経由にする
  if (process.env.RELEASE_ANNOUNCE_GH_CLI === '1') {
    const { execFileSync } = await import('node:child_process')
    return JSON.parse(execFileSync('gh', ['api', pathname], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }))
  }
  const res = await fetch(`https://api.github.com/${pathname}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(ghToken() ? { Authorization: `Bearer ${ghToken()}` } : {}),
    },
  })
  if (!res.ok) throw new Error(`GitHub ${pathname}: HTTP ${res.status}`)
  return res.json()
}

async function getPr(number) {
  return gh(`repos/${REPO}/pulls/${number}`)
}

/** base..head の間に main へ入った PR（まとめ PR は中身に展開） */
export async function collectPrs(base, head) {
  const compare = await gh(`repos/${REPO}/compare/${base}...${head}`)
  const seen = new Set()
  const result = []
  for (const commit of compare.commits || []) {
    const pulls = await gh(`repos/${REPO}/commits/${commit.sha}/pulls`)
    for (const pr of pulls) {
      if (!pr.merged_at || pr.base?.ref !== 'main' || seen.has(pr.number)) continue
      seen.add(pr.number)
      result.push(...(await expandPr(await getPr(pr.number), seen)))
    }
  }
  return result
}

async function expandPr(pr, seen) {
  if (pr.head?.ref === 'staging') {
    const commits = await gh(`repos/${REPO}/pulls/${pr.number}/commits?per_page=100`)
    const inner = []
    for (const n of prNumbersFromCommitMessages(commits.map((c) => c.commit.message))) {
      if (seen.has(n)) continue
      seen.add(n)
      try {
        inner.push(await getPr(n))
      } catch (e) {
        console.warn(`PR #${n} を読めませんでした: ${e.message}`)
      }
    }
    return inner
  }
  // 「#1450 を本番へ反映」の PR にお知らせ欄が無ければ、元の PR の欄を使う
  if (!parseNotice(pr.body)) {
    for (const m of String(pr.title).matchAll(/#(\d+)/g)) {
      try {
        const src = await getPr(Number(m[1]))
        if (parseNotice(src.body)) return [{ ...pr, body: src.body, labels: [...(pr.labels || []), ...(src.labels || [])] }]
      } catch {
        // 読めなければそのまま
      }
    }
  }
  return [pr]
}

// ---------------- 画像 ----------------

function loadPlaywright() {
  const base = process.env.PLAYWRIGHT_MODULE_DIR
  const req = createRequire(base ? path.join(path.resolve(base), 'noop.js') : import.meta.url)
  return req('playwright')
}

async function captureScreens(screens) {
  if (!screens.length) return []
  const { chromium } = loadPlaywright()
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
  const files = []
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
    })
    for (const s of screens) {
      const page = await context.newPage()
      try {
        await page.goto(s.url, { waitUntil: 'networkidle', timeout: 45000 })
        await page.waitForTimeout(1500)
        if (await page.getByText('ページが見つかりません').count()) throw new Error('ページが見つかりません と表示された')
        files.push({ name: `screen-${files.length + 1}.png`, data: await page.screenshot({ type: 'png' }), label: s.label })
      } catch (e) {
        console.warn(`画面を撮れませんでした ${s.url}: ${e.message}`)
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
  return files
}

async function downloadImages(images, startIndex) {
  const files = []
  for (const img of images) {
    try {
      const res = await fetch(img.url, { redirect: 'follow' })
      const type = res.headers.get('content-type') || ''
      if (!res.ok || !type.startsWith('image/')) throw new Error(`HTTP ${res.status} ${type}`)
      const ext = type.includes('jpeg') ? 'jpg' : type.split('/')[1].split(';')[0] || 'png'
      files.push({ name: `image-${startIndex + files.length + 1}.${ext}`, data: Buffer.from(await res.arrayBuffer()), label: img.label })
    } catch (e) {
      console.warn(`画像を取れませんでした ${img.url}: ${e.message}`)
    }
  }
  return files
}

/** 投稿に付ける画像（撮った画面 → 本文の画像の順、最大4枚） */
export async function collectFiles(a) {
  return [...(await captureScreens(a.screens)), ...(await downloadImages(a.images, a.screens.length))].slice(0, MAX_IMAGES)
}

// ---------------- Discord ----------------

export function discordTarget(env = process.env) {
  if (env.DISCORD_RELEASE_WEBHOOK_URL) {
    return { url: `${env.DISCORD_RELEASE_WEBHOOK_URL.replace(/\?.*$/, '')}?wait=true`, headers: {} }
  }
  if (env.DISCORD_BOT_TOKEN && env.DISCORD_RELEASE_CHANNEL_ID) {
    return {
      url: `https://discord.com/api/v10/channels/${env.DISCORD_RELEASE_CHANNEL_ID}/messages`,
      headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
    }
  }
  return null
}

async function postDiscord(target, content, files) {
  const form = new FormData()
  form.append(
    'payload_json',
    JSON.stringify({
      content,
      allowed_mentions: { parse: [] },
      attachments: files.map((f, i) => ({ id: i, filename: f.name, description: f.label || undefined })),
    }),
  )
  files.forEach((f, i) => form.append(`files[${i}]`, new Blob([f.data]), f.name))
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(target.url, { method: 'POST', headers: target.headers, body: form })
    if (res.status === 429) {
      const wait = Number((await res.json().catch(() => ({}))).retry_after || 2)
      await new Promise((r) => setTimeout(r, Math.ceil(wait * 1000) + 500))
      continue
    }
    if (!res.ok) throw new Error(`Discord HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`)
    return
  }
  throw new Error('Discord: 送信の上限に当たり続けたため止めました')
}

// ---------------- main ----------------

function parseArgs(argv) {
  const args = { dryRun: false, out: 'release-announce-out' }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--dry-run') args.dryRun = true
    else if (a === '--base') args.base = argv[++i]
    else if (a === '--head') args.head = argv[++i]
    else if (a === '--prs') args.prs = argv[++i].split(',').map((s) => Number(s.replace('#', '').trim())).filter(Boolean)
    else if (a === '--out') args.out = argv[++i]
  }
  return args
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  let prs
  if (args.prs?.length) {
    const seen = new Set(args.prs)
    prs = []
    for (const n of args.prs) prs.push(...(await expandPr(await getPr(n), seen)))
  } else if (args.base && args.head) {
    prs = await collectPrs(args.base, args.head)
  } else {
    throw new Error('--base と --head、または --prs を指定してください')
  }

  const announcements = prs.map(buildAnnouncement).filter(Boolean)
  console.log(`対象 PR ${prs.length} 件 → お知らせ ${announcements.length} 件`)
  if (!announcements.length) return

  const target = args.dryRun ? null : discordTarget()
  if (!args.dryRun && !target) {
    console.log('Discord の送り先（DISCORD_RELEASE_WEBHOOK_URL か DISCORD_BOT_TOKEN+DISCORD_RELEASE_CHANNEL_ID）が未設定のため送りません')
    return
  }
  if (args.dryRun) await mkdir(args.out, { recursive: true })

  const heading = `📢 **MMQ を更新しました**（${jstStamp()}）`
  for (const [i, a] of announcements.entries()) {
    const files = await collectFiles(a)
    const content = formatContent(a, { heading: i === 0 ? heading : '' })
    if (args.dryRun) {
      const prefix = path.join(args.out, `${String(i + 1).padStart(2, '0')}-pr${a.number}`)
      await writeFile(`${prefix}.txt`, content + '\n')
      for (const f of files) await writeFile(`${prefix}-${f.name}`, f.data)
      console.log(`--- #${a.number}（画像 ${files.length} 枚）\n${content}`)
    } else {
      await postDiscord(target, content, files)
      console.log(`送信 #${a.number}（画像 ${files.length} 枚）`)
      await new Promise((r) => setTimeout(r, 2000))
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
