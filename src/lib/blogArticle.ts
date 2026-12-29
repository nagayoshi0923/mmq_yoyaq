/**
 * 特集・キャンペーン・ブログ記事の本文を、画面に出す部品（見出し・文章・画像・作品カード・タグの作品一覧・キャラ紹介）に分ける。
 * QW-20261116-001（2026-11-17「特集はブログ機能で記事を作るイメージ」、2026-12-26「自前のAIに記事を作らせられる一般的な形に」）。
 *
 * 本文はふつうの Markdown（ChatGPT や Claude がそのまま書ける形）。
 *   # / ## / ### 見出し、- 箇条書き、1. 番号付き、> 引用、--- 区切り線、**太字**、[文字](URL) リンク、![説明](画像URL) 画像
 * 次の行は、その 1 行だけで書くと部品になる（Notion や WordPress の「URL を貼るとカードになる」と同じ考え方）。
 *   https://mmq.game/scenario/<作品のURL名>                作品カード（次の公演・空席は表示のたびに最新）
 *   https://mmq.game/<団体>/scenario/<作品のURL名>         同上
 *   [作品名](https://mmq.game/scenario/<作品のURL名>)      同上（リンクの形でもよい）
 *   https://mmq.game/scenario?genre=推理重視                そのカテゴリの作品を自動で並べる（&exclude=URL名,URL名 で手で外す）
 * 前の書き方（[[作品:ID]] [[タグ:…]] [[キャラ:作品ID:キャラID]]）もそのまま使える。キャラ紹介はこの書き方だけ。
 */

export type ArticleBlock =
  | { kind: 'h1'; text: string }
  | { kind: 'h2'; text: string }
  | { kind: 'h3'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list_item'; text: string }
  | { kind: 'ordered_item'; text: string; number: number }
  | { kind: 'quote'; text: string }
  | { kind: 'rule' }
  | { kind: 'spacer' }
  | { kind: 'image'; url: string; caption: string }
  /** scenarioId は作品ID（UUID）または作品ページの URL 名（slug）。source は見つからないときに出す元の行 */
  /** org: URL が /<団体>/scenario/<slug> のときの団体の URL 名（MMQ全体の記事で、どの店舗の作品かを決める） */
  | { kind: 'work'; scenarioId: string; source?: string; org?: string }
  | { kind: 'tag'; tag: string; excludeIds: string[] }
  | { kind: 'character'; scenarioId: string; characterId: string }

const WORK_RE = /^\[\[作品:([^\]|:]+)\]\]$/
const TAG_RE = /^\[\[タグ:([^\]|]+)(?:\|除く:([^\]]*))?\]\]$/
const CHARACTER_RE = /^\[\[キャラ:([^\]:]+):([^\]]+)\]\]$/
const IMAGE_RE = /^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/
const LINK_ONLY_RE = /^\[([^\]]*)\]\(([^\s)]+)\)$/
const ORDERED_RE = /^(\d+)[.)]\s+(.*)$/

/** MMQ の作品ページ・一覧ページとみなす場所（本番・確認サイト・相対パス） */
function mmqUrl(raw: string): URL | null {
  const text = raw.trim().replace(/^<|>$/g, '')
  try {
    const url = text.startsWith('/') ? new URL(text, 'https://mmq.game') : new URL(text)
    if (!/^https?:$/.test(url.protocol)) return null
    const host = url.hostname
    if (host === 'mmq.game' || host === 'www.mmq.game' || host === 'localhost' || host.endsWith('.vercel.app')) return url
    return null
  } catch {
    return null
  }
}

function decodeSegment(v: string): string {
  try { return decodeURIComponent(v) } catch { return v }
}

/** 1 行が作品カードやカテゴリ一覧の URL なら、その部品にする */
export function blockFromUrl(raw: string, source = raw): ArticleBlock | null {
  const url = mmqUrl(raw)
  if (!url) return null
  const seg = url.pathname.split('/').filter(Boolean).map(decodeSegment)
  // /scenario/<slug> ・ /<団体>/scenario/<slug>
  const at = seg.length === 2 && seg[0] === 'scenario' ? 1 : seg.length === 3 && seg[1] === 'scenario' ? 2 : -1
  if (at > 0 && seg[at]) return at === 2 ? { kind: 'work', scenarioId: seg[at], source, org: seg[0] } : { kind: 'work', scenarioId: seg[at], source }
  // /scenario?genre=… ・ /<団体>/catalog?genre=…
  const isList = (seg.length === 1 && seg[0] === 'scenario') || (seg.length === 2 && seg[1] === 'catalog')
  const genre = url.searchParams.get('genre')?.trim()
  if (isList && genre) {
    const excludeIds = (url.searchParams.get('exclude') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    return { kind: 'tag', tag: genre, excludeIds }
  }
  return null
}

export function parseArticleBlocks(content: string): ArticleBlock[] {
  const blocks: ArticleBlock[] = []
  for (const raw of content.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim()
    if (line === '') {
      blocks.push({ kind: 'spacer' })
      continue
    }
    let m = line.match(WORK_RE)
    if (m) {
      blocks.push({ kind: 'work', scenarioId: m[1].trim() })
      continue
    }
    m = line.match(TAG_RE)
    if (m) {
      const excludeIds = (m[2] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
      blocks.push({ kind: 'tag', tag: m[1].trim(), excludeIds })
      continue
    }
    m = line.match(CHARACTER_RE)
    if (m) {
      blocks.push({ kind: 'character', scenarioId: m[1].trim(), characterId: m[2].trim() })
      continue
    }
    m = line.match(IMAGE_RE)
    if (m) {
      blocks.push({ kind: 'image', caption: m[1].trim(), url: m[2] })
      continue
    }
    const fromUrl = blockFromUrl(line) ?? (() => {
      const link = line.match(LINK_ONLY_RE)
      return link ? blockFromUrl(link[2], line) : null
    })()
    if (fromUrl) {
      blocks.push(fromUrl)
      continue
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) blocks.push({ kind: 'rule' })
    else if (line.startsWith('### ')) blocks.push({ kind: 'h3', text: line.slice(4).trim() })
    else if (line.startsWith('## ')) blocks.push({ kind: 'h2', text: line.slice(3).trim() })
    else if (line.startsWith('# ')) blocks.push({ kind: 'h1', text: line.slice(2).trim() })
    else if (line.startsWith('- ') || line.startsWith('* ') || line.startsWith('・')) blocks.push({ kind: 'list_item', text: line.replace(/^(- |\* |・)/, '').trim() })
    else if (line.startsWith('>')) blocks.push({ kind: 'quote', text: line.replace(/^>\s?/, '') })
    else if ((m = line.match(ORDERED_RE))) blocks.push({ kind: 'ordered_item', number: Number(m[1]), text: m[2] })
    else blocks.push({ kind: 'paragraph', text: line })
  }
  return blocks
}

/** 文中の **太字** と [文字](URL) を部品に分ける（HTML は使わない） */
export type InlinePart = { kind: 'text'; text: string } | { kind: 'bold'; text: string } | { kind: 'link'; text: string; href: string }

const INLINE_RE = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^\s)]+)\)/g

export function parseInline(text: string): InlinePart[] {
  const parts: InlinePart[] = []
  let last = 0
  for (const m of text.matchAll(INLINE_RE)) {
    const at = m.index ?? 0
    if (at > last) parts.push({ kind: 'text', text: text.slice(last, at) })
    if (m[1] !== undefined) parts.push({ kind: 'bold', text: m[1] })
    else {
      const href = m[3]
      const safe = /^(https?:\/\/|\/|#|mailto:)/.test(href)
      parts.push(safe ? { kind: 'link', text: m[2], href } : { kind: 'text', text: m[0] })
    }
    last = at + m[0].length
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts
}

/** 記事が使う作品ID（作品カード・キャラ紹介）とタグ。まとめて 1 回で読むため */
/**
 * 記事が参照する作品とカテゴリ。scenarioRefs は団体付きの URL で書いた作品の「団体/URL 名」
 * （MMQ全体の記事でどの店舗の作品かを決めるのに使う。店舗の記事では scenarioIds だけで足りる）
 */
export function articleReferences(blocks: readonly ArticleBlock[]): { scenarioIds: string[]; scenarioRefs: string[]; tags: string[] } {
  const ids = new Set<string>()
  const pairs = new Set<string>()
  const tags = new Set<string>()
  for (const b of blocks) {
    // 作品ID（UUID）の URL は作品IDで引く（URL 名の無い作品）。団体は画面側で workRefKey(団体, 作品ID) で選ぶ
    if (b.kind === 'work' && b.org && !UUID_LIKE.test(b.scenarioId)) pairs.add(workRefKey(b.org, b.scenarioId))
    else if (b.kind === 'work' || b.kind === 'character') ids.add(b.scenarioId)
    if (b.kind === 'tag') tags.add(b.tag)
  }
  return { scenarioIds: [...ids], scenarioRefs: [...pairs], tags: [...tags] }
}

const UUID_LIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** 「団体の URL 名/作品の URL 名」 */
export const workRefKey = (org: string, slug: string) => `${org}/${slug}`

/** 記事の中で作品カードとして出した作品（タグの自動一覧ではもう出さない） */
export function featuredWorkIds(blocks: readonly ArticleBlock[]): Set<string> {
  return new Set(blocks.filter((b): b is Extract<ArticleBlock, { kind: 'work' }> => b.kind === 'work').map((b) => b.scenarioId))
}

/** 目次（## の見出し） */
export function articleHeadings(blocks: readonly ArticleBlock[]): string[] {
  return blocks.filter((b): b is Extract<ArticleBlock, { kind: 'h2' }> => b.kind === 'h2').map((b) => b.text)
}

/** 作品カード: 作品ページの URL を 1 行で置く（AI が書いても人が貼ってもカードになる） */
export const workLine = (organizationSlug: string, slugOrId: string) => `https://mmq.game/${organizationSlug}/scenario/${encodeURIComponent(slugOrId)}`
export const workShortcode = (scenarioId: string) => `[[作品:${scenarioId}]]`
export const characterShortcode = (scenarioId: string, characterId: string) => `[[キャラ:${scenarioId}:${characterId}]]`
/** カテゴリの作品一覧: 作品一覧ページの URL を 1 行で置く */
export function tagLine(tag: string, excludeSlugs: readonly string[] = []): string {
  const q = new URLSearchParams({ genre: tag })
  if (excludeSlugs.length > 0) q.set('exclude', excludeSlugs.join(','))
  return `https://mmq.game/scenario?${q.toString()}`
}
export function tagShortcode(tag: string, excludeIds: readonly string[] = []): string {
  return excludeIds.length > 0 ? `[[タグ:${tag}|除く:${excludeIds.join(',')}]]` : `[[タグ:${tag}]]`
}
export const imageMarkdown = (url: string, caption: string) => `![${caption.replace(/[[\]]/g, '')}](${url})`

/** 本文のカーソル位置に、部品を 1 行として差し込む（前後に改行を補う） */
export function insertLineAt(content: string, position: number, line: string): { content: string; cursor: number } {
  const pos = Math.max(0, Math.min(position, content.length))
  const before = content.slice(0, pos)
  const after = content.slice(pos)
  const lead = before === '' || before.endsWith('\n') ? '' : '\n'
  const trail = after.startsWith('\n') ? '' : '\n'
  const next = `${before}${lead}${line}${trail}${after}`
  return { content: next, cursor: before.length + lead.length + line.length + trail.length }
}

/** キャラ紹介の候補を探す（名前・職業・紹介文に言葉を含む） */
export function characterMatches(c: { name?: string | null; occupation?: string | null; description?: string | null }, query: string): boolean {
  const q = query.trim()
  if (!q) return true
  const words = q === 'メガネ' || q === '眼鏡' || q === 'めがね' ? ['メガネ', '眼鏡', 'めがね'] : [q]
  const hay = `${c.name ?? ''} ${c.occupation ?? ''} ${c.description ?? ''}`
  return words.some((w) => hay.includes(w))
}

/**
 * 「AIへの頼み方をコピー」で渡す文。ChatGPT や Claude に貼ると、そのまま本文に貼れる Markdown で記事を書いてくれる。
 * 作品の一覧（作品名・URL・カテゴリ）を付けるので、AI は作品カードにしたい作品の URL をそのまま1行で置ける。
 */
export function buildAiArticlePrompt(params: {
  organizationName: string
  kindLabel: string
  scenarios: ReadonlyArray<{ title: string; url: string; genre: readonly string[] | null; synopsis?: string | null }>
  categories: readonly string[]
}): string {
  const list = params.scenarios.slice(0, 300).map((s) => {
    const genre = s.genre && s.genre.length > 0 ? s.genre.join('・') : '—'
    const synopsis = s.synopsis ? shortSynopsis(s.synopsis) : '—'
    return `- ${s.title}｜${s.url}｜${genre}｜${synopsis}`
  })
  return [
    `マーダーミステリーの予約サイト MMQ（${params.organizationName}）に載せる「${params.kindLabel}」の記事を書いてください。`,
    '',
    '【テーマ】',
    '（ここに、どんな記事にしたいかを書いてください。例：年末に友達と遊びたい推理重視の3本）',
    '',
    '【書き方】',
    '- 本文だけを Markdown で書いてください。タイトルと要約は最初の2行に「タイトル：」「要約：」として書いてください。',
    '- 見出しは「## 」、小見出しは「### 」、箇条書きは「- 」、強調は **太字**、リンクは [文字](URL)、区切り線は「---」。',
    '- 作品を紹介するところでは、下の一覧にある作品の URL だけを1行で書いてください。サイトではその行が、画像・あらすじ・人数・次の公演・予約ボタンのついたカードになります。',
    '- 作品カードの行のすぐ下に、一覧の「あらすじ」をもとにした2〜3文の紹介を、あなたの言葉で要約して書いてください（どんな物語か・どんな人におすすめか）。',
    '- あるカテゴリの作品をまとめて並べたいときは、https://mmq.game/scenario?genre=カテゴリ名 を1行で書くと、そのカテゴリの作品が自動で並びます。',
    '- 画像を入れたいところは ![画像の説明](画像のURL) と書くか、[ここに画像：説明] と書いておいてください（あとで差し替えます）。',
    '- あらすじより先の内容（ネタバレ）や、一覧に無い作品・料金・日時は書かないでください。',
    '',
    params.categories.length > 0 ? `【使えるカテゴリ】\n${params.categories.join('、')}\n` : '',
    '【作品の一覧（作品名｜URL｜カテゴリ｜あらすじの冒頭）】',
    ...list,
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n')
}

/** AI への頼み方に載せるあらすじは、改行をつめて冒頭 80 字まで（一覧が長くなりすぎないように） */
function shortSynopsis(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > 80 ? `${flat.slice(0, 80)}…` : flat
}

/** AI が本文の頭に書いた「タイトル：」「要約：」の行を取り出す（無ければ null） */
export function splitTitleLines(content: string): { title: string; excerpt: string; content: string } | null {
  let title = ''
  let excerpt = ''
  const lines = content.replace(/\r\n?/g, '\n').split('\n')
  const rest = lines.filter((line) => {
    const t = line.trim().match(/^(?:#+\s*)?(?:\*\*)?タイトル(?:\*\*)?[:：]\s*(.+)$/)
    if (t && !title) { title = t[1].replace(/\*\*/g, '').trim(); return false }
    const e = line.trim().match(/^(?:\*\*)?要約(?:\*\*)?[:：]\s*(.+)$/)
    if (e && !excerpt) { excerpt = e[1].replace(/\*\*/g, '').trim(); return false }
    return true
  })
  if (!title && !excerpt) return null
  return { title, excerpt, content: rest.join('\n').replace(/^\n+/, '') }
}
