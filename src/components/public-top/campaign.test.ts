import { describe, expect, it } from 'vitest'
import { CAMPAIGN_GENRE, isCampaignScenario, pickCampaignScenarios } from './campaign'
import { newArrivalDateIfTarget, pickNewArrivals } from './newArrivals'

describe('キャンペーンの作品', () => {
  it('カテゴリに「キャンペーン」が入っている作品だけがキャンペーン', () => {
    expect(isCampaignScenario([CAMPAIGN_GENRE])).toBe(true)
    expect(isCampaignScenario(['ホラー', CAMPAIGN_GENRE])).toBe(true)
    expect(isCampaignScenario(['イベント'])).toBe(false)
    expect(isCampaignScenario([])).toBe(false)
    expect(isCampaignScenario(null)).toBe(false)
  })

  it('キャンペーン欄は次の公演の早い順、公演の無いものは後ろ', () => {
    const list = pickCampaignScenarios([
      { title: 'い', genres: [CAMPAIGN_GENRE], next_date: null },
      { title: 'ろ', genres: [CAMPAIGN_GENRE], next_date: '2027-01-15' },
      { title: 'は', genres: ['新作'], next_date: '2027-01-01' },
      { title: 'に', genres: [CAMPAIGN_GENRE], next_date: '2027-01-02' },
    ])
    expect(list.map((x) => x.title)).toEqual(['に', 'ろ', 'い'])
  })

  it('キャンペーンの作品は新作一覧・カタログの「新作」に入らない', () => {
    const today = '2026-12-26'
    const picks = pickNewArrivals([
      { title: '特別キャンペーン『A』', release_date: null, listed_at: '2026-12-23T08:00:00Z', genres: [CAMPAIGN_GENRE] },
      { title: '新しい作品', release_date: null, listed_at: '2026-12-20T08:00:00Z', genres: [] },
    ], today)
    expect(picks.map((p) => p.item.title)).toEqual(['新しい作品'])
    expect(newArrivalDateIfTarget({ new_arrival_target: true, release_date: null, listed_at: '2026-12-23T08:00:00Z', genres: [CAMPAIGN_GENRE] }, today)).toBeNull()
    expect(newArrivalDateIfTarget({ new_arrival_target: true, release_date: null, listed_at: '2026-12-23T08:00:00Z', genres: [] }, today)).not.toBeNull()
  })
})
