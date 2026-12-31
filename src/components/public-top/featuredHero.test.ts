import { describe, expect, it } from 'vitest'
import type { PublicPerformance } from '@/lib/publicPerformanceSearch'
import type { PlatformScenario } from '@/pages/PlatformTop/hooks/platformTopData'
import { featuredPerformancesForArea, pickFeaturedHero, weekStartJst, weeklyOrder, resizedImageUrl, resizedSrcSet } from './featuredHero'

const HONTEN = 'org-honten'
const SAPPORO = 'org-sapporo'

function scenario(id: string, over: Partial<PlatformScenario> = {}): PlatformScenario {
  return {
    id, slug: id, title: `作品${id}`, author: '', key_visual_url: `https://x.supabase.co/storage/v1/object/public/key-visuals/${id}.jpg`,
    genres: [], player_count_min: 4, player_count_max: 6, release_date: null, listed_at: '2025-01-01T00:00:00Z',
    new_arrival_target: false, organizations: [{ organization_id: HONTEN, available_from: null, available_until: null }], is_recommended: false,
    ...over,
  }
}
function perf(scenarioId: string, over: Partial<PublicPerformance> = {}): PublicPerformance {
  return {
    id: `${scenarioId}-${over.date ?? '2026-12-28'}`, date: '2026-12-28', start_time: '14:00:00', end_time: null, store_id: 's', store_name: '新宿店',
    prefecture: '東京都', organization_id: HONTEN, organization_slug: 'queens-waltz', organization_name: 'QW', scenario_id: scenarioId, scenario_slug: scenarioId,
    title: '', key_visual_url: null, player_count_min: 4, player_count_max: 6, duration_minutes: 180, fee: 4000, available_seats: 3,
    current_participants: 1, reservation_deadline_hours: 0, genres: [], beginner_friendly: false,
    ...over,
  }
}
const base = { allowedOrganizationIds: new Set([HONTEN]), today: '2026-12-26', pathOf: (s: PlatformScenario) => `/scenario/${s.slug}` }

describe('大きな作品画像の作品選び', () => {
  it('本店の作品で、画像があり、本店に空席ありの公演がある作品だけ', () => {
    const items = pickFeaturedHero({
      ...base,
      scenarios: [
        scenario('ok'),
        scenario('noimage', { key_visual_url: null }),
        scenario('sapporo', { organizations: [{ organization_id: SAPPORO, available_from: null, available_until: null }] }),
        scenario('full'),
        scenario('noperf'),
        scenario('campaign', { genres: ['キャンペーン'] }),
        scenario('sapporoPerfOnly'),
      ],
      performances: [perf('ok'), perf('noimage'), perf('sapporo', { organization_id: SAPPORO }), perf('full', { available_seats: 0 }),
        perf('campaign'), perf('sapporoPerfOnly', { organization_id: SAPPORO })],
    })
    expect(items.map((i) => i.scenarioId)).toEqual(['ok'])
    expect(items[0]).toMatchObject({ path: '/scenario/ok', next: { date: '2026-12-28', storeName: '新宿店', seats: 3 } })
  })

  it('次の公演はいちばん早い空席ありの公演', () => {
    const [item] = pickFeaturedHero({ ...base, scenarios: [scenario('a')], performances: [perf('a', { date: '2027-01-05' }), perf('a', { date: '2026-12-27', available_seats: 0 }), perf('a', { date: '2026-12-30', start_time: '19:00:00' })] })
    expect(item.next).toMatchObject({ date: '2026-12-30', startTime: '19:00:00' })
  })

  it('新作を先に最大 2 本、残りは週替わり。6 本まで', () => {
    const ids = ['n1', 'n2', 'n3', 'a', 'b', 'c', 'd', 'e', 'f']
    const scenarios = ids.map((id) => scenario(id, id.startsWith('n') ? { release_date: `2026-12-${10 + Number(id[1])}` } : {}))
    const items = pickFeaturedHero({ ...base, scenarios, performances: ids.map((id) => perf(id)) })
    expect(items).toHaveLength(6)
    expect(items.slice(0, 2).map((i) => [i.scenarioId, i.isNew])).toEqual([['n3', true], ['n2', true]])
    expect(items.slice(2).every((i) => !i.isNew)).toBe(true)
  })

  it('同じ週（月〜日）は同じ並び、月曜に並びが変わる（画像の縮小を月100枚の無料枠に収める）', () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ id: `s${i}` }))
    expect(weekStartJst('2026-12-29')).toBe('2026-12-28') // 火 → 月
    expect(weekStartJst('2026-12-28')).toBe('2026-12-28') // 月
    expect(weekStartJst('2027-01-03')).toBe('2026-12-28') // 日
    expect(weeklyOrder(items, '2027-01-03')).toEqual(weeklyOrder(items, '2026-12-28'))
    expect(weeklyOrder(items, '2027-01-04')).not.toEqual(weeklyOrder(items, '2027-01-03'))
  })

  it('許可された組織が無ければ何も出さない', () => {
    expect(pickFeaturedHero({ ...base, allowedOrganizationIds: new Set(), scenarios: [scenario('a')], performances: [perf('a')] })).toEqual([])
  })
})

describe('端末の幅に合わせて縮めた画像', () => {
  it('Storage の画像は /render/image/ の幅指定、ほかはそのまま', () => {
    expect(resizedImageUrl('https://x.supabase.co/storage/v1/object/public/key-visuals/a.jpg', 480))
      .toBe('https://x.supabase.co/storage/v1/render/image/public/key-visuals/a.jpg?width=480&quality=75')
    expect(resizedImageUrl('https://example.com/a.jpg', 480)).toBe('https://example.com/a.jpg')
    expect(resizedSrcSet('https://x.supabase.co/storage/v1/object/public/key-visuals/a.jpg')).toContain('width=1920&quality=75 1920w')
    expect(resizedSrcSet('https://example.com/a.jpg')).toBeUndefined()
  })
})

describe('大きな作品画像のエリアでの切り替え', () => {
  const performances = [
    perf('tokyo', { prefecture: '東京都', store_name: '大塚店' }),
    perf('saitama', { prefecture: '埼玉県', store_name: '大宮店' }),
    perf('both', { prefecture: '東京都', date: '2026-12-28', store_name: '大塚店' }),
    perf('both', { prefecture: '埼玉県', date: '2027-01-05', store_name: '大宮店' }),
  ]
  const scenarios = [scenario('tokyo'), scenario('saitama'), scenario('both')]

  it('エリアを選んでいないときは全部の公演から選ぶ', () => {
    const items = pickFeaturedHero({ ...base, scenarios, performances: featuredPerformancesForArea(performances, null) })
    expect(items.map((i) => i.scenarioId).sort()).toEqual(['both', 'saitama', 'tokyo'])
  })

  it('埼玉を選ぶと埼玉に公演がある作品だけになり、次の公演も埼玉の公演になる', () => {
    const items = pickFeaturedHero({ ...base, scenarios, performances: featuredPerformancesForArea(performances, '埼玉県') })
    expect(items.map((i) => i.scenarioId).sort()).toEqual(['both', 'saitama'])
    expect(items.find((i) => i.scenarioId === 'both')?.next).toMatchObject({ date: '2027-01-05', storeName: '大宮店' })
  })

  it('本店の公演が無いエリア（北海道）では何も出さない（画像の欄ごと出ない）', () => {
    const items = pickFeaturedHero({ ...base, scenarios, performances: featuredPerformancesForArea(performances, '北海道') })
    expect(items).toEqual([])
  })
})
