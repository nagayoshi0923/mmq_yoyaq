import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ scenarioApi: { getPublic: vi.fn() } }))

import { featuredPrivateIds, sortForPicker, type PrivateScenarioRow } from './orgPrivateScenarios'
import { filterPrivateScenarios } from '@/components/private-booking/PrivateScenarioGrid'

const row = (id: string, title: string, extra: Partial<PrivateScenarioRow> = {}): PrivateScenarioRow => ({
  id, title, author: '', duration: 180, player_count_min: 4, player_count_max: 6, ...extra,
})

describe('組織トップ「貸切で遊ぶ」の人気の作品（えいきち 2026-11-15・12-09）', () => {
  it('受付中のおすすめ作品を先に、上限まで', () => {
    const rows = [row('a', 'あ'), row('b', 'い', { is_recommended: true }), row('c', 'う', { closed: true, is_recommended: true }), row('d', 'え')]
    expect([...featuredPrivateIds(rows, 2)]).toEqual(['b', 'a'])
    expect(sortForPicker(rows, new Set(['b'])).map((r) => r.id)).toEqual(['b', 'a', 'd', 'c'])
  })

  it('作品名はカタカナ・ひらがな・全角半角・空白の違いを気にせず探せる', () => {
    const rows = [row('a', 'アカツキ の 人形'), row('b', 'ＭＭＱ殺人事件')]
    expect(filterPrivateScenarios(rows, 'あかつき', null).map((r) => r.id)).toEqual(['a'])
    expect(filterPrivateScenarios(rows, 'mmq', null).map((r) => r.id)).toEqual(['b'])
  })
})
