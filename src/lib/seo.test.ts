import { describe, expect, it } from 'vitest'
import {
  isPublicStoresPath,
  scenarioCanonicalPath,
  orgBookingTitle,
  orgHasPublicBookingStore,
  scenarioPageDescription,
  scenarioPageTitle,
  shouldNoindexPath,
  slugifyScenarioTitle,
  stripSeoQuery,
  toCanonicalUrl,
} from './seo'

describe('seo', () => {
  it('_v クエリを canonical から除く', () => {
    expect(stripSeoQuery('/scenario/foo?_v=2')).toBe('/scenario/foo')
    expect(stripSeoQuery('/scenario/foo?utm_source=google&gclid=abc&_gl=abc')).toBe('/scenario/foo')
    expect(stripSeoQuery('/scenario/foo?tab=private&_v=2')).toBe('/scenario/foo?tab=private')
    expect(toCanonicalUrl('/scenario/foo?_v=2')).toBe('https://mmq.game/scenario/foo')
  })

  it('作品名タイトルを検索向けに組み立てる', () => {
    expect(scenarioPageTitle('白いウサギは歌わない')).toContain('白いウサギは歌わない')
    expect(scenarioPageTitle('白いウサギは歌わない')).toContain('マーダーミステリー')
    expect(scenarioPageDescription({ title: '作品A', synopsis: 'あ'.repeat(300) }).length).toBeLessThanOrEqual(160)
    expect(orgBookingTitle('クインズワルツ')).toContain('クインズワルツ')
  })

  it('同じ作品でも、団体のページと共通のページでタイトルと説明文を分ける', () => {
    const work = { title: '作品A', synopsis: 'あらすじ', playerCountMin: 6, playerCountMax: 7, duration: 240 }
    expect(scenarioPageTitle('作品A', '団体B')).toBe('作品Aの公演日程・予約｜団体B | マーダーミステリー MMQ')
    expect(scenarioPageTitle('作品A')).toBe('作品Aのあらすじ・人数・公演店舗 | マーダーミステリー MMQ')
    expect(scenarioPageDescription({ ...work, organizationName: '団体B' }))
      .toBe('団体Bで遊べるマーダーミステリー「作品A」（6〜7人・約240分）の公演日程・空席・料金の確認と予約。あらすじ')
    expect(scenarioPageDescription(work))
      .toBe('マーダーミステリー「作品A」（6〜7人・約240分）のあらすじと、公演している店舗・直近の日程。あらすじ')
    expect(scenarioPageDescription({ title: '作品A' })).not.toContain('（')
  })

  it('管理パスは noindex、公開 /stores は index', () => {
    expect(shouldNoindexPath('stores', '/stores')).toBe(false)
    expect(shouldNoindexPath('stores', '/queens-waltz/stores')).toBe(true)
    expect(shouldNoindexPath('login', '/login')).toBe(true)
    expect(shouldNoindexPath('blog-detail', '/queens-waltz/blog/hello')).toBe(false)
    expect(shouldNoindexPath('blog', '/queens-waltz/blog')).toBe(true)
    expect(shouldNoindexPath('platform-top', '/')).toBe(false)
  })

  it('公開 /stores はゲスト追い出し対象外、管理 /{org}/stores は対象', () => {
    expect(isPublicStoresPath('stores', '/stores')).toBe(true)
    expect(isPublicStoresPath('stores', '/queens-waltz/stores')).toBe(false)
    expect(isPublicStoresPath('schedule', '/stores')).toBe(false)
  })

  it('店舗のない組織は sitemap に載せない', () => {
    expect(orgHasPublicBookingStore([])).toBe(false)
    expect(orgHasPublicBookingStore([{ status: 'active', ownership_type: 'office' }])).toBe(false)
    expect(orgHasPublicBookingStore([{ status: 'inactive', ownership_type: 'owned' }])).toBe(false)
    expect(orgHasPublicBookingStore([{ status: 'active', ownership_type: 'owned' }])).toBe(true)
    expect(orgHasPublicBookingStore([{ status: 'active', ownership_type: null }])).toBe(true)
  })

  it('日本語タイトルの slug は id フォールバックになる', () => {
    expect(slugifyScenarioTitle('SORCIER', 'abc')).toBe('sorcier')
    expect(slugifyScenarioTitle('白いウサギは歌わない', 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).toBe(
      's-aaaaaaaabbbbcccc',
    )
  })

  it('作品ページの正規パスは、団体のページなら団体のページ自身', () => {
    expect(scenarioCanonicalPath('senjin-regasutoria', 'queens-waltz')).toBe('/queens-waltz/scenario/senjin-regasutoria')
    expect(scenarioCanonicalPath('senjin-regasutoria')).toBe('/scenario/senjin-regasutoria')
    expect(scenarioCanonicalPath('senjin-regasutoria', null)).toBe('/scenario/senjin-regasutoria')
  })
})
