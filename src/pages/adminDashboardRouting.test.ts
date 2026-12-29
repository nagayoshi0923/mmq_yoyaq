import { describe, expect, it } from 'vitest'
import { ADMIN_PATHS, parsePath } from './adminDashboardRouting'

describe('URL から表示するページを決める', () => {
  it('トップ・マイページ・グループ招待・シナリオ共通詳細', () => {
    expect(parsePath('/').page).toBeTruthy()
    expect(parsePath('/group/invite/ABC123')).toMatchObject({ page: expect.any(String) })
    expect(parsePath('/scenario/some-slug')).toMatchObject({ page: expect.any(String) })
  })
  it('組織の管理ページは組織の略称と管理ページ名に分ける', () => {
    const r = parsePath('/queens-waltz/schedule')
    expect(r.organizationSlug).toBe('queens-waltz')
    expect(r.page).toBe('schedule')
    expect(ADMIN_PATHS).toContain('schedule')
  })
  it('貸切を始めるページ（MMQ 全体トップの「参加店舗から選ぶ」の行き先）は組織の略称として扱わない', () => {
    expect(parsePath('/private-booking/select-organization')).toEqual({ page: 'private-booking-start', scenarioId: null, organizationSlug: null })
    expect(parsePath('/queens-waltz/private-booking-select')).toMatchObject({ page: 'private-booking-select', organizationSlug: 'queens-waltz' })
  })
  it('主な URL の結果を固定する（移す前の規則のまま）', () => {
    const paths = ['/', '/mypage', '/mypage/reservation/r1', '/queens-waltz', '/queens-waltz/private-booking-management', '/blog/abc', '/org/queens-waltz/contact', '/dev/components', '/group/create', '/group/manage/g1', '/admin/scenario-masters', '/scenarios/edit/s1']
    expect(Object.fromEntries(paths.map(p => [p, parsePath(p)]))).toMatchSnapshot()
  })

  it('特集の一覧と、MMQ全体の記事（/features/<slug>）。店舗の記事は /<団体>/blog/<slug>', () => {
    expect(parsePath('/features')).toEqual({ page: 'feature-list', scenarioId: null, organizationSlug: null })
    expect(parsePath('/features/winter-3')).toEqual({ page: 'feature-article', scenarioId: 'winter-3', organizationSlug: null })
    expect(parsePath('/queens-waltz/blog/winter-3')).toMatchObject({ page: 'blog-detail', scenarioId: 'winter-3', organizationSlug: 'queens-waltz' })
  })

  it('エリアページと店舗ページ（#1361）', () => {
    expect(parsePath('/area/' + encodeURIComponent('東京都') + '/' + encodeURIComponent('新宿区'))).toEqual({ page: 'area', scenarioId: '東京都/新宿区', organizationSlug: null })
    expect(parsePath('/area/' + encodeURIComponent('埼玉県'))).toEqual({ page: 'area', scenarioId: '埼玉県', organizationSlug: null })
    expect(parsePath('/queens-waltz/store/s1')).toEqual({ page: 'store-detail', scenarioId: 's1', organizationSlug: 'queens-waltz' })
    expect(ADMIN_PATHS).not.toContain('area')
  })
})
