import { describe, expect, it } from 'vitest'
import { chunkChatEntries, noticeLineResolver } from './groupChatMessages'
import type { PrivateGroupMessage } from '@/types'

const at = (min: number) => new Date(Date.UTC(2026, 9, 10, 0, min)).toISOString()
const sys = (id: string, body: Record<string, unknown>, member_id: string | null = 'org', min = 0) =>
  ({ id, group_id: 'g', member_id, message: JSON.stringify({ type: 'system', ...body }), created_at: at(min) }) as unknown as PrivateGroupMessage

describe('チャットのお知らせ（#1038 の残り）', () => {
  it('リマインドの宛先は名前ではなく保存済みのメンバー id で判定する（未読の集計は名前を持たない）', () => {
    const lineOf = noticeLineResolver({ getMemberName: () => '', current: null, status: 'confirmed', myMemberId: 'm1' })
    const forMe = lineOf(sys('1', { action: 'date_answer_reminder', kind: 'survey', names: ['三郎'], memberIds: ['m1'] }))
    expect(forMe).toMatchObject({ notable: true, link: { target: 'survey' } })
    const sameName = lineOf(sys('2', { action: 'date_answer_reminder', kind: 'casting', names: [''], memberIds: ['m2'] }))
    expect(sameName?.notable).toBeUndefined()
  })
  it('配役方法を渡せば「配役が確定しました」を数えられる', () => {
    const withMethod = noticeLineResolver({ getMemberName: () => '', current: null, status: 'confirmed', myMemberId: 'm1', charAssignmentMethod: 'survey' })
    const without = noticeLineResolver({ getMemberName: () => '', current: null, status: 'confirmed', myMemberId: 'm1' })
    const m = sys('1', { action: 'character_assignment' })
    expect(withMethod(m)).toMatchObject({ text: '配役が確定しました', notable: true })
    expect(without(m)?.hidden).toBe(true)
  })
  it('同じ文面のお知らせが続いても消さず、件数を添えてまとめる', () => {
    const plain = (t: string) => ({ kind: 'member_joined', text: t })
    const lineOf = (msg: { message: string }) => plain(msg.message)
    const m = (id: string, message: string) => ({ id, group_id: 'g', member_id: null, message, created_at: at(0) }) as never
    const entries = chunkChatEntries([m('1', 'Aさんが参加'), m('2', 'Bさんが参加'), m('3', 'Aさんが参加'), m('4', 'Aさんが参加')], lineOf as never)
    expect(entries.map(e => (e.kind === 'line' ? e.lines.map(l => l.text).join('+') : 'msg'))).toEqual(['Aさんが参加（3件）+Bさんが参加'])
  })
})
