import { describe, expect, it, vi } from 'vitest'
import {
  buildDigestContent,
  closeSettledGmRequests,
  closedNoticeContent,
  deleteRequestMessages,
  DIGEST_MARKER,
  messageReferencesRequest,
  needsAnswer,
  sendGmRequestDigests,
  type DiscordMessage,
} from '../../supabase/functions/_shared/gm-request-notices'

const REQ = '738cbe1e-e817-4e23-a79c-04f659aaa0c6'
const OTHER = '11111111-2222-3333-4444-555555555555'

function requestMessage(id: string, reservationId: string, content = '<@948177811393363988>\n\n**【貸切希望】赤の導線（候補1件）を受け付けました。**\n出勤可能な日程を選択してください。\n\n**シナリオ：** 赤の導線'): DiscordMessage {
  return {
    id, content, author: { bot: true },
    components: [
      { components: [{ custom_id: `date_1_${reservationId}_5ad5d5c1e52f3240e353` }] },
      { components: [{ custom_id: `gm_unavailable_${reservationId}_5ad5d5c1e52f3240e353` }] },
    ],
  }
}

/** 書き込みを記録する Discord の偽物 */
function fakeDiscord(channels: Record<string, DiscordMessage[]>, guildId = '999000000000000001') {
  const calls: Array<{ method: string; url: string; body?: any }> = []
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    const method = (init?.method || 'GET').toUpperCase()
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const list = url.match(/channels\/(\d+)\/messages\?/)
    if (method === 'GET' && list) return new Response(JSON.stringify(channels[list[1]] ?? []), { status: 200 })
    const channel = url.match(/channels\/(\d+)$/)
    if (method === 'GET' && channel) return new Response(JSON.stringify({ id: channel[1], guild_id: guildId }), { status: 200 })
    if (method === 'DELETE') return new Response(null, { status: 204 })
    return new Response(JSON.stringify({ id: '123' }), { status: 200 })
  })
  return { fetchFn, calls }
}

/** supabase-js の呼び出しの形だけをまねる。テーブルごとに返す行を決める。 */
function fakeClient(tables: Record<string, any[]>, opts: { claimOk?: boolean } = {}) {
  const writes: Array<{ table: string; op: string; values: any }> = []
  const from = (table: string) => {
    const chain: any = {}
    let rows = tables[table] ?? []
    const self = () => chain
    for (const name of ['select', 'eq', 'not', 'gte', 'order', 'limit', 'in']) chain[name] = (..._args: any[]) => {
      if (name === 'eq' && _args[0] === 'reservation_id') rows = rows.filter(r => r.reservation_id === _args[1])
      if (name === 'in' && _args[0] === 'id') rows = rows.filter(r => (_args[1] as string[]).includes(r.id))
      return self()
    }
    chain.then = (resolve: any) => resolve({ data: rows, error: null })
    chain.upsert = (values: any) => {
      writes.push({ table, op: 'upsert', values })
      return { select: () => ({ maybeSingle: async () => ({ data: opts.claimOk === false ? null : { id: 'claim' }, error: null }) }) }
    }
    chain.update = (values: any) => {
      writes.push({ table, op: 'update', values })
      return { eq: async () => ({ error: null }) }
    }
    chain.delete = () => {
      writes.push({ table, op: 'delete', values: null })
      const done: any = { eq: () => done, then: (resolve: any) => resolve({ error: null }) }
      return done
    }
    return chain
  }
  return { client: { from }, writes }
}

describe('messageReferencesRequest', () => {
  it('ボタンの custom_id で同じ申込の打診を見分ける', () => {
    expect(messageReferencesRequest(requestMessage('1', REQ), REQ)).toBe(true)
    expect(messageReferencesRequest(requestMessage('1', OTHER), REQ)).toBe(false)
  })
  it('人の投稿やボタンを消した後のメッセージは対象外', () => {
    expect(messageReferencesRequest({ ...requestMessage('1', REQ), author: { bot: false } }, REQ)).toBe(false)
    expect(messageReferencesRequest({ ...requestMessage('1', REQ), components: [] }, REQ)).toBe(false)
  })
})

describe('closedNoticeContent', () => {
  it('決まった申込は「担当が決まりました」にし、メンションと選択のお願いを外す', () => {
    const text = closedNoticeContent('confirmed', requestMessage('1', REQ).content!)
    expect(text.startsWith('✅ **この貸切は担当が決まりました。回答は不要です。**')).toBe(true)
    expect(text).not.toContain('<@948177811393363988>')
    expect(text).not.toContain('出勤可能な日程を選択してください')
    expect(text).toContain('**シナリオ：** 赤の導線')
  })
  it('取り下げ・お断りは別の文言', () => {
    expect(closedNoticeContent('cancelled', 'x')).toContain('取り下げ・お断り')
  })
})

describe('closeSettledGmRequests', () => {
  it('決まった申込の打診だけを書き換えてボタンを消す', async () => {
    const { client } = fakeClient({
      reservations: [{ id: REQ, organization_id: 'org', status: 'confirmed', updated_at: '2026-12-07T00:00:00Z' }],
      gm_availability_responses: [{ reservation_id: REQ, staff_id: 's1' }],
      staff: [{ id: 's1', discord_channel_id: '100000000000000001' }],
    })
    const { fetchFn, calls } = fakeDiscord({ '100000000000000001': [requestMessage('m1', REQ), requestMessage('m2', OTHER)] })
    const result = await closeSettledGmRequests({ client, getToken: async () => 'token', fetchFn, now: new Date('2026-12-07T00:10:00Z') })
    expect(result).toEqual({ requests: 1, closed: 1, errors: 0 })
    const patches = calls.filter(c => c.method === 'PATCH')
    expect(patches).toHaveLength(1)
    expect(patches[0].url).toContain('/messages/m1')
    expect(patches[0].body.components).toEqual([])
    expect(patches[0].body.allowed_mentions).toEqual({ parse: [] })
  })
})

describe('deleteRequestMessages', () => {
  it('再通知の前に同じ申込の古い打診だけを消す', async () => {
    const { fetchFn, calls } = fakeDiscord({ '100000000000000001': [requestMessage('m1', REQ), requestMessage('m2', OTHER)] })
    expect(await deleteRequestMessages(fetchFn, 'token', '100000000000000001', REQ)).toBe(1)
    expect(calls.filter(c => c.method === 'DELETE').map(c => c.url)).toEqual([
      'https://discord.com/api/v10/channels/100000000000000001/messages/m1',
    ])
  })
})

describe('needsAnswer', () => {
  const row = { reservation_id: REQ, staff_id: 's', responded_at: null, notified_at: '2026-12-05T00:00:00Z', response_status: 'pending' }
  it('まだ誰も出られると答えていない申込は、未回答の人に聞く', () => {
    expect(needsAnswer(row, 'pending_gm', null)).toBe(true)
  })
  it('回答済み・未送信・回答を締めた申込は除く', () => {
    expect(needsAnswer({ ...row, responded_at: '2026-12-05T01:00:00Z' }, 'pending_gm', null)).toBe(false)
    expect(needsAnswer({ ...row, notified_at: null }, 'pending_gm', null)).toBe(false)
    expect(needsAnswer(row, 'confirmed', null)).toBe(false)
  })
  it('誰かが答えた後は、その後に再通知された人だけ', () => {
    expect(needsAnswer(row, 'gm_confirmed', '2026-12-06T00:00:00Z')).toBe(false)
    expect(needsAnswer({ ...row, notified_at: '2026-12-06T05:00:00Z' }, 'gm_confirmed', '2026-12-06T00:00:00Z')).toBe(true)
  })
})

describe('buildDigestContent', () => {
  it('件数・作品・最初の候補とリンクを1通にまとめる', () => {
    const text = buildDigestContent([
      { reservationId: REQ, title: '赤の導線', candidates: [{ date: '2027-03-06', timeSlot: 'afternoon', startTime: '14:30' }, { date: '2027-03-07' }], link: 'https://discord.com/channels/1/2/3' },
    ], new Date('2026-12-07T03:00:00Z'))
    expect(text).toContain(`${DIGEST_MARKER} 1件**（12/7 12時時点）`)
    expect(text).toContain('① 【赤の導線】3/6(土) 昼 14:30〜 ほか1件 → [通知を開く](https://discord.com/channels/1/2/3)')
  })
})

describe('sendGmRequestDigests', () => {
  const tables = () => ({
    reservations: [
      { id: REQ, organization_id: 'org', status: 'pending_gm', title: '【貸切希望】赤の導線', candidate_datetimes: { candidates: [{ date: '2027-03-06', timeSlot: 'afternoon', startTime: '14:30' }] } },
      { id: OTHER, organization_id: 'org', status: 'pending_gm', title: '過去の申込', candidate_datetimes: { candidates: [{ date: '2026-11-01' }] } },
    ],
    gm_availability_responses: [
      { reservation_id: REQ, staff_id: 's1', responded_at: null, notified_at: '2026-12-05T00:00:00Z', response_status: 'pending' },
      { reservation_id: OTHER, staff_id: 's1', responded_at: null, notified_at: '2026-10-05T00:00:00Z', response_status: 'pending' },
      { reservation_id: REQ, staff_id: 's2', responded_at: '2026-12-05T01:00:00Z', notified_at: '2026-12-05T00:00:00Z', response_status: 'all_unavailable' },
    ],
    staff: [
      { id: 's1', organization_id: 'org', status: 'active', discord_channel_id: '100000000000000001', discord_user_id: '948177811393363988' },
      { id: 's2', organization_id: 'org', status: 'active', discord_channel_id: '100000000000000002', discord_user_id: '948177811393363989' },
    ],
  })

  it('12時台以外は何もしない', async () => {
    const { client } = fakeClient(tables())
    const { fetchFn } = fakeDiscord({})
    const result = await sendGmRequestDigests({ client, getToken: async () => 't', fetchFn, isEnabled: async () => true, now: new Date('2026-12-07T05:00:00Z') })
    expect(result.skipped).toBe('not_digest_hour')
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('未回答で先の日付がある申込だけを、前のまとめを消してから1通で送る', async () => {
    const { client, writes } = fakeClient(tables())
    const oldDigest: DiscordMessage = { id: 'old', content: `${DIGEST_MARKER} 3件**`, author: { bot: true } }
    const { fetchFn, calls } = fakeDiscord({ '100000000000000001': [oldDigest, requestMessage('m1', REQ)] })
    const result = await sendGmRequestDigests({ client, getToken: async () => 't', fetchFn, isEnabled: async () => true, now: new Date('2026-12-07T03:00:00Z') })
    expect(result).toEqual({ channels: 1, sent: 1, errors: 0 })
    expect(calls.filter(c => c.method === 'DELETE').map(c => c.url)).toEqual(['https://discord.com/api/v10/channels/100000000000000001/messages/old'])
    const posts = calls.filter(c => c.method === 'POST')
    expect(posts).toHaveLength(1)
    expect(posts[0].url).toBe('https://discord.com/api/v10/channels/100000000000000001/messages')
    expect(posts[0].body.content).toContain('<@948177811393363988>')
    expect(posts[0].body.content).toContain('【赤の導線】')
    expect(posts[0].body.content).not.toContain('【【')
    expect(posts[0].body.content).toContain('https://discord.com/channels/999000000000000001/100000000000000001/m1')
    expect(posts[0].body.content).not.toContain('過去の申込')
    expect(posts[0].body.allowed_mentions).toEqual({ parse: [], users: ['948177811393363988'] })
    expect(writes.find(w => w.op === 'upsert')?.values.dedupe_key).toBe('100000000000000001:2026-12-07')
    expect(writes.find(w => w.op === 'update')?.values.status).toBe('completed')
  })

  it('同じ日に2回目は送らない（先に記録した行と重なる）', async () => {
    const { client } = fakeClient(tables(), { claimOk: false })
    const { fetchFn, calls } = fakeDiscord({})
    const result = await sendGmRequestDigests({ client, getToken: async () => 't', fetchFn, isEnabled: async () => true, now: new Date('2026-12-07T03:30:00Z') })
    expect(result.sent).toBe(0)
    expect(calls.filter(c => c.method === 'POST')).toHaveLength(0)
  })

  it('過去のメッセージを読めないチャンネルでも、リンクなしでまとめは送る', async () => {
    const { client, writes } = fakeClient(tables())
    const base = fakeDiscord({})
    const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
      if (/messages\?/.test(url)) return new Response('{"message":"Missing Access"}', { status: 403 })
      return base.fetchFn(url, init)
    })
    const result = await sendGmRequestDigests({ client, getToken: async () => 't', fetchFn, isEnabled: async () => true, now: new Date('2026-12-07T03:00:00Z') })
    expect(result).toEqual({ channels: 1, sent: 1, errors: 0 })
    const post = base.calls.find(c => c.method === 'POST')
    expect(post?.body.content).toContain('【赤の導線】')
    expect(post?.body.content).not.toContain('https://discord.com/channels/')
    expect(base.calls.filter(c => c.method === 'DELETE')).toHaveLength(0)
    expect(writes.find(w => w.op === 'update')?.values.status).toBe('completed')
  })

  it('送る前に失敗したら「きょう送った」印を外して次の実行でやり直せるようにする', async () => {
    const { client, writes } = fakeClient(tables())
    const fetchFn = vi.fn(async (url: string, _init?: RequestInit) => {
      if (/channels\/\d+$/.test(url)) throw new Error('network down')
      return new Response('[]', { status: 200 })
    })
    const result = await sendGmRequestDigests({ client, getToken: async () => 't', fetchFn, isEnabled: async () => true, now: new Date('2026-12-07T03:00:00Z') })
    expect(result).toEqual({ channels: 1, sent: 0, errors: 1 })
    expect(writes.map(w => w.op)).toEqual(['upsert', 'delete'])
    expect(fetchFn.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'POST')).toBe(false)
  })

  it('送った後に失敗したら二重に送らないよう失敗として残す', async () => {
    const { client, writes } = fakeClient(tables())
    const base = fakeDiscord({})
    const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
      if ((init?.method || 'GET').toUpperCase() === 'POST') throw new Error('timeout')
      return base.fetchFn(url, init)
    })
    const result = await sendGmRequestDigests({ client, getToken: async () => 't', fetchFn, isEnabled: async () => true, now: new Date('2026-12-07T03:00:00Z') })
    expect(result.errors).toBe(1)
    expect(writes.map(w => w.op)).toEqual(['upsert', 'update'])
    expect(writes[1].values.status).toBe('failed')
  })

  it('組織の貸切Discord通知が止まっていれば送らない', async () => {
    const { client } = fakeClient(tables())
    const { fetchFn, calls } = fakeDiscord({})
    await sendGmRequestDigests({ client, getToken: async () => 't', fetchFn, isEnabled: async () => false, now: new Date('2026-12-07T03:00:00Z') })
    expect(calls).toHaveLength(0)
  })
})
