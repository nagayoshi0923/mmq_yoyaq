// 貸切のGM打診（Discordのボタン付き通知）の後始末とまとめ通知。
//
// えいきちさん（2026-12-06）: 担当作品が多いスタッフには打診が何十件も重なり、どれに返事すればいいか分からなくなる。
//  A. 決まった・取り下げ・お断りの申込は、届いている打診を「回答不要」に書き換えてボタンを消す
//  B. 返事が必要な申込だけを、1日1回（12時台）チャンネルごとに1通へまとめる。前日のまとめは消す
//  再通知（全員）は未回答の人にだけ送り、同じ申込の古い打診は消してから送る（notify-private-booking-discord）
//
// 打診のメッセージIDは保存していないため、各GMチャンネルの直近のBotメッセージを読み、
// ボタンの custom_id（date_{n}_{予約ID}_{版} / gm_unavailable_{予約ID}_{版}）から対象を見つける。
// 保存不要なので、この改修より前に送った打診も同じ方法で閉じられる。
//
// 検証環境では outbound-guard が Discord への書き込み（POST/PATCH/DELETE）を止める。読み取り（GET）は通る。

/** GMの回答をまだ集めている状態。これ以外になった申込の打診は閉じる。 */
export const GM_REQUEST_OPEN_STATUSES = ['pending', 'pending_gm', 'gm_confirmed', 'pending_store'] as const
const CONFIRMED_STATUSES = new Set(['confirmed', 'checked_in', 'completed'])
export const DIGEST_MARKER = '📋 **お返事待ちの貸切'
const DISCORD_API = 'https://discord.com/api/v10'
const DIGEST_MAX_ITEMS = 15
const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮']

export type DiscordMessage = {
  id: string
  content?: string
  author?: { bot?: boolean }
  components?: Array<{ components?: Array<{ custom_id?: string }> }>
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export function isOpenGmRequestStatus(status: string | null | undefined): boolean {
  return (GM_REQUEST_OPEN_STATUSES as readonly string[]).includes(status ?? '')
}

/** このメッセージが、指定した貸切申込の打診（ボタン付き）か */
export function messageReferencesRequest(message: DiscordMessage, reservationId: string): boolean {
  if (!message?.author?.bot || !reservationId) return false
  return (message.components ?? []).some(row => (row?.components ?? []).some(button => {
    const id = typeof button?.custom_id === 'string' ? button.custom_id : ''
    if (id.startsWith(`gm_unavailable_${reservationId}_`) || id === `gm_unavailable_${reservationId}`) return true
    if (!id.startsWith('date_')) return false
    return id.split('_')[2] === reservationId
  }))
}

/** 閉じた打診の本文。日時などの情報は残し、メンションと「選択してください」は外す。 */
export function closedNoticeContent(status: string, originalContent: string): string {
  const header = CONFIRMED_STATUSES.has(status)
    ? '✅ **この貸切は担当が決まりました。回答は不要です。** ご協力ありがとうございました。'
    : '🗂️ **この貸切申込は取り下げ・お断りになりました。回答は不要です。**'
  const body = (originalContent || '')
    .split('\n')
    .filter(line => !/^\s*(<@!?\d+>\s*)+$/.test(line))
    .filter(line => !line.includes('出勤可能な日程を選択してください'))
    .filter(line => !line.startsWith('⚠️ **既存予定と重複') && !line.startsWith('（自分の予定を確認'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return `${header}\n\n${body}`.slice(0, 2000)
}

/** チャンネルの直近のメッセージ（最大 pages×100 件、新しい順） */
export async function listChannelMessages(fetchFn: FetchLike, token: string, channelId: string, pages = 2): Promise<DiscordMessage[]> {
  const all: DiscordMessage[] = []
  let before: string | null = null
  for (let page = 0; page < pages; page++) {
    const url = `${DISCORD_API}/channels/${channelId}/messages?limit=100${before ? `&before=${before}` : ''}`
    const response = await fetchFn(url, { headers: { Authorization: `Bot ${token}` } })
    if (!response.ok) throw new Error(`Discordのメッセージを読めません（HTTP ${response.status}）`)
    const batch = await response.json() as DiscordMessage[]
    if (!Array.isArray(batch) || batch.length === 0) break
    all.push(...batch)
    if (batch.length < 100) break
    before = batch[batch.length - 1].id
  }
  return all
}

/** 同じ申込の古い打診を消す（再通知の前）。消した件数を返す。 */
export async function deleteRequestMessages(fetchFn: FetchLike, token: string, channelId: string, reservationId: string, messages?: DiscordMessage[]): Promise<number> {
  const list = messages ?? await listChannelMessages(fetchFn, token, channelId)
  let deleted = 0
  for (const message of list.filter(m => messageReferencesRequest(m, reservationId))) {
    const response = await fetchFn(`${DISCORD_API}/channels/${channelId}/messages/${message.id}`, {
      method: 'DELETE', headers: { Authorization: `Bot ${token}` },
    })
    if (response.ok || response.status === 404) deleted++
  }
  return deleted
}

type Client = any
type TokenLookup = (organizationId: string) => Promise<string | null>

async function channelsForRequest(client: Client, organizationId: string, reservationId: string): Promise<string[]> {
  const { data: rows, error } = await client.from('gm_availability_responses')
    .select('staff_id').eq('organization_id', organizationId).eq('reservation_id', reservationId)
  if (error) throw error
  const staffIds = [...new Set((rows ?? []).map((r: any) => r.staff_id).filter(Boolean))]
  if (staffIds.length === 0) return []
  const { data: staff, error: staffError } = await client.from('staff')
    .select('id,discord_channel_id').eq('organization_id', organizationId).in('id', staffIds)
  if (staffError) throw staffError
  return [...new Set((staff ?? []).map((s: any) => (s.discord_channel_id || '').trim()).filter(Boolean))] as string[]
}

/**
 * A: 回答を集め終えた申込（決定・取り下げ・お断り）の打診を書き換えてボタンを消す。
 * 定期実行（5分ごと）で直近 lookbackMinutes に状態が変わった申込だけを見る。何度実行しても同じ結果になる。
 */
export async function closeSettledGmRequests(opts: {
  client: Client; getToken: TokenLookup; fetchFn: FetchLike; now?: Date; lookbackMinutes?: number; limit?: number
}): Promise<{ requests: number; closed: number; errors: number }> {
  const now = opts.now ?? new Date()
  const since = new Date(now.getTime() - (opts.lookbackMinutes ?? 30) * 60_000).toISOString()
  const { data: settled, error } = await opts.client.from('reservations')
    .select('id,organization_id,status,updated_at')
    .eq('reservation_type', 'private_booking')
    .not('status', 'in', `(${GM_REQUEST_OPEN_STATUSES.join(',')})`)
    .gte('updated_at', since)
    .order('updated_at', { ascending: true })
    .limit(opts.limit ?? 50)
  if (error) throw error
  const cache = new Map<string, DiscordMessage[]>()
  let closed = 0
  let errors = 0
  for (const request of settled ?? []) {
    try {
      const token = await opts.getToken(request.organization_id)
      if (!token) continue
      for (const channelId of await channelsForRequest(opts.client, request.organization_id, request.id)) {
        try {
          if (!cache.has(channelId)) cache.set(channelId, await listChannelMessages(opts.fetchFn, token, channelId))
          for (const message of cache.get(channelId)!.filter(m => messageReferencesRequest(m, request.id))) {
            const response = await opts.fetchFn(`${DISCORD_API}/channels/${channelId}/messages/${message.id}`, {
              method: 'PATCH',
              headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ content: closedNoticeContent(request.status, message.content ?? ''), components: [], allowed_mentions: { parse: [] } }),
            })
            if (response.ok) {
              closed++
              message.components = []
            } else errors++
          }
        } catch (e) {
          errors++
          console.warn('⚠️ 打診の書き換えに失敗:', channelId, e instanceof Error ? e.message : e)
        }
      }
    } catch (e) {
      errors++
      console.warn('⚠️ 打診の後始末に失敗:', request.id, e instanceof Error ? e.message : e)
    }
  }
  return { requests: (settled ?? []).length, closed, errors }
}

export type DigestCandidate = { date: string; timeSlot?: string; startTime?: string; endTime?: string }
export type DigestItem = { reservationId: string; title: string; candidates: DigestCandidate[]; link?: string | null }

function jstDate(now: Date): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)
}
function jstHour(now: Date): number {
  return new Date(now.getTime() + 9 * 3600_000).getUTCHours()
}
const SLOT: Record<string, string> = { morning: '朝', afternoon: '昼', evening: '夜' }
const WEEKDAY = ['日', '月', '火', '水', '木', '金', '土']
function candidateLabel(c: DigestCandidate): string {
  const m = c.date.match(/^\d{4}-(\d{2})-(\d{2})$/)
  const day = m ? `${Number(m[1])}/${Number(m[2])}(${WEEKDAY[new Date(`${c.date}T12:00:00+09:00`).getUTCDay()]})` : c.date
  const slot = SLOT[c.timeSlot ?? ''] ?? c.timeSlot ?? ''
  return [day, slot, c.startTime ? `${c.startTime}〜` : ''].filter(Boolean).join(' ')
}

/** B: まとめ通知の本文（メンションを除く） */
export function buildDigestContent(items: DigestItem[], now: Date): string {
  const d = jstDate(now)
  const head = `${DIGEST_MARKER} ${items.length}件**（${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))} 12時時点）`
  const shown = items.slice(0, DIGEST_MAX_ITEMS)
  const lines = shown.map((item, i) => {
    const first = item.candidates[0]
    const rest = item.candidates.length > 1 ? ` ほか${item.candidates.length - 1}件` : ''
    const when = first ? `${candidateLabel(first)}${rest}` : '候補日時は通知を確認'
    const link = item.link ? ` → [通知を開く](${item.link})` : ''
    return `${CIRCLED[i]} 【${item.title}】${when}${link}`
  })
  if (items.length > shown.length) lines.push(`ほか${items.length - shown.length}件`)
  const foot = 'それぞれの通知のボタンから回答してください（出られない日だけなら「全て不可」）。決まった申込は自動で一覧から外れます。'
  return [head, '', ...lines, '', foot].join('\n').slice(0, 2000)
}

type ResponseRow = { reservation_id: string; staff_id: string; responded_at: string | null; notified_at: string | null; response_status: string | null }

/**
 * 返事が必要な打診か。
 * - まだ誰も「出られる」と答えていない申込（pending / pending_gm / pending_store）で、本人が未回答
 * - 誰かが答えた後（gm_confirmed）でも、その後に本人へ再通知した申込（ほかのGMにも聞きたいとき）
 */
export function needsAnswer(row: ResponseRow, status: string, firstAvailableAt: string | null): boolean {
  if (row.responded_at || !row.notified_at) return false
  if (!isOpenGmRequestStatus(status)) return false
  if (status !== 'gm_confirmed') return true
  return Boolean(firstAvailableAt && row.notified_at > firstAvailableAt)
}

export function futureCandidates(candidates: DigestCandidate[] | null | undefined, today: string): DigestCandidate[] {
  return (candidates ?? []).filter(c => typeof c?.date === 'string' && c.date >= today)
}

/**
 * B: 12時台に1回、チャンネルごとに返事が必要な打診を1通にまとめて送る。0件なら送らない。前のまとめは消す。
 * 同じ日に2回送らないよう、discord_notification_queue に (組織, 'gm_request_digest', チャンネル:JST日付) で先に記録する。
 */
export async function sendGmRequestDigests(opts: {
  client: Client; getToken: TokenLookup; fetchFn: FetchLike; isEnabled: (organizationId: string) => Promise<boolean>; now?: Date; force?: boolean
}): Promise<{ skipped?: string; channels: number; sent: number; errors: number }> {
  const now = opts.now ?? new Date()
  if (!opts.force && jstHour(now) !== 12) return { skipped: 'not_digest_hour', channels: 0, sent: 0, errors: 0 }
  const today = jstDate(now)

  const { data: requests, error } = await opts.client.from('reservations')
    .select('id,organization_id,status,title,candidate_datetimes')
    .eq('reservation_type', 'private_booking')
    .in('status', [...GM_REQUEST_OPEN_STATUSES])
  if (error) throw error
  const requestById = new Map((requests ?? []).map((r: any) => [r.id, r]))
  if (requestById.size === 0) return { channels: 0, sent: 0, errors: 0 }

  const { data: responses, error: responseError } = await opts.client.from('gm_availability_responses')
    .select('reservation_id,staff_id,responded_at,notified_at,response_status')
    .in('reservation_id', [...requestById.keys()])
  if (responseError) throw responseError
  const firstAvailable = new Map<string, string>()
  for (const r of (responses ?? []) as ResponseRow[]) {
    if (r.response_status === 'available' && r.responded_at) {
      const prev = firstAvailable.get(r.reservation_id)
      if (!prev || r.responded_at < prev) firstAvailable.set(r.reservation_id, r.responded_at)
    }
  }
  const waiting = ((responses ?? []) as ResponseRow[]).filter(r => {
    const req: any = requestById.get(r.reservation_id)
    return req && needsAnswer(r, req.status, firstAvailable.get(r.reservation_id) ?? null)
      && futureCandidates(req.candidate_datetimes?.candidates, today).length > 0
  })
  const staffIds = [...new Set(waiting.map(r => r.staff_id))]
  if (staffIds.length === 0) return { channels: 0, sent: 0, errors: 0 }
  const { data: staffRows, error: staffError } = await opts.client.from('staff')
    .select('id,organization_id,status,discord_channel_id,discord_user_id').in('id', staffIds)
  if (staffError) throw staffError

  // チャンネル単位にまとめる（同じチャンネルを共有するGMは1通にする）
  const byChannel = new Map<string, { organizationId: string; userIds: Set<string>; reservationIds: Set<string> }>()
  for (const s of staffRows ?? []) {
    const channelId = (s.discord_channel_id || '').trim()
    if (!channelId || s.status !== 'active') continue
    const entry = byChannel.get(channelId) ?? { organizationId: s.organization_id, userIds: new Set(), reservationIds: new Set() }
    if (s.discord_user_id) entry.userIds.add(String(s.discord_user_id))
    for (const r of waiting.filter(w => w.staff_id === s.id)) {
      if ((requestById.get(r.reservation_id) as any)?.organization_id === s.organization_id) entry.reservationIds.add(r.reservation_id)
    }
    if (entry.reservationIds.size > 0) byChannel.set(channelId, entry)
  }

  let sent = 0
  let errors = 0
  const enabledCache = new Map<string, boolean>()
  for (const [channelId, entry] of byChannel) {
    let claimId: string | null = null
    let posted = false
    try {
      if (!enabledCache.has(entry.organizationId)) enabledCache.set(entry.organizationId, await opts.isEnabled(entry.organizationId))
      if (!enabledCache.get(entry.organizationId)) continue
      const token = await opts.getToken(entry.organizationId)
      if (!token) continue
      const webhookUrl = `${DISCORD_API}/channels/${channelId}/messages`
      const { data: claim, error: claimError } = await opts.client.from('discord_notification_queue').upsert({
        organization_id: entry.organizationId, webhook_url: webhookUrl, notification_type: 'gm_request_digest',
        reference_id: null, dedupe_key: `${channelId}:${today}`, status: 'sending', message_payload: {},
        retry_count: 0, max_retries: 1, next_retry_at: now.toISOString(), updated_at: now.toISOString(),
      }, { onConflict: 'organization_id,notification_type,dedupe_key', ignoreDuplicates: true }).select('id').maybeSingle()
      if (claimError) throw claimError
      if (!claim?.id) continue // きょうはもう送った
      claimId = claim.id

      // 過去のメッセージが読めなくても、まとめ自体は送る（元の打診へのリンクと古いまとめの削除だけあきらめる）
      let messages: DiscordMessage[] = []
      try {
        messages = await listChannelMessages(opts.fetchFn, token, channelId)
      } catch (e) {
        console.warn('⚠️ まとめ通知: 過去のメッセージを読めないためリンクなしで送ります:', channelId, e instanceof Error ? e.message : e)
      }
      let guildId: string | null = null
      const channelResponse = await opts.fetchFn(`${DISCORD_API}/channels/${channelId}`, { headers: { Authorization: `Bot ${token}` } })
      if (channelResponse.ok) guildId = (await channelResponse.json())?.guild_id ?? null

      const items: DigestItem[] = [...entry.reservationIds].map(id => {
        const req: any = requestById.get(id)
        const original = messages.find(m => messageReferencesRequest(m, id))
        return {
          reservationId: id,
          title: (String(req.title || '').replace(/^【貸切希望】\s*/, '').trim()) || '貸切',
          candidates: futureCandidates(req.candidate_datetimes?.candidates, today),
          link: original && guildId ? `https://discord.com/channels/${guildId}/${channelId}/${original.id}` : null,
        }
      }).sort((a, b) => (a.candidates[0]?.date ?? '').localeCompare(b.candidates[0]?.date ?? ''))

      for (const old of messages.filter(m => m.author?.bot && (m.content ?? '').includes(DIGEST_MARKER))) {
        await opts.fetchFn(`${DISCORD_API}/channels/${channelId}/messages/${old.id}`, { method: 'DELETE', headers: { Authorization: `Bot ${token}` } })
      }

      const users = [...entry.userIds].filter(id => /^\d+$/.test(id))
      const body = buildDigestContent(items, now)
      const payload = {
        content: users.length > 0 ? `${users.map(id => `<@${id}>`).join(' ')}\n${body}`.slice(0, 2000) : body,
        allowed_mentions: { parse: [], users },
      }
      posted = true
      const response = await opts.fetchFn(webhookUrl, {
        method: 'POST', headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      })
      const ok = response.ok
      const { error: markError } = await opts.client.from('discord_notification_queue').update({
        status: ok ? 'completed' : 'failed', message_payload: payload,
        last_error: ok ? null : `HTTP ${response.status}`, updated_at: new Date().toISOString(),
      }).eq('id', claim.id)
      if (markError) console.warn('⚠️ まとめ通知の記録に失敗:', channelId, markError.message)
      if (ok) sent++
      else errors++
    } catch (e) {
      errors++
      console.warn('⚠️ まとめ通知に失敗:', channelId, e instanceof Error ? e.message : e)
      if (claimId) {
        // 送る前に失敗したときは「きょう送った」印を外して次の実行でやり直す。送った後の失敗は二重送信を避けて失敗のまま残す。
        const release = posted
          ? opts.client.from('discord_notification_queue').update({ status: 'failed', last_error: e instanceof Error ? e.message.slice(0, 500) : 'error', updated_at: new Date().toISOString() }).eq('id', claimId)
          : opts.client.from('discord_notification_queue').delete().eq('id', claimId).eq('status', 'sending')
        const { error: releaseError } = await release
        if (releaseError) console.warn('⚠️ まとめ通知の後始末に失敗:', channelId, releaseError.message)
      }
    }
  }
  return { channels: byChannel.size, sent, errors }
}
