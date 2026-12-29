import { describe, expect, it } from 'vitest'
import { blogArticlePath, blogListPath, displayUntilLabel } from './paths'

describe('特集の URL', () => {
  it('MMQ全体の記事は /features/<slug>、店舗の記事は /<団体>/blog/<slug>', () => {
    expect(blogArticlePath({ slug: '冬の3本', organization_slug: 'queens-waltz', is_platform: true })).toBe('/features/%E5%86%AC%E3%81%AE3%E6%9C%AC')
    expect(blogArticlePath({ slug: 'a', organization_slug: 'queens-waltz', is_platform: false })).toBe('/queens-waltz/blog/a')
    expect(blogArticlePath({ slug: 'a', organization_slug: 'queens-waltz' })).toBe('/queens-waltz/blog/a')
    expect(blogListPath('queens-waltz')).toBe('/features?org=queens-waltz')
    expect(blogListPath(null)).toBe('/features')
  })

  it('表示を終える日は日本時間の日付で「M/Dまで」', () => {
    expect(displayUntilLabel('2027-01-31T23:59:59+09:00')).toBe('1/31まで')
    expect(displayUntilLabel(null)).toBeNull()
  })
})
