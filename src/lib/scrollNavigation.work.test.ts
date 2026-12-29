import { expect, it } from 'vitest'
import { isNavigationChange } from './scrollNavigation'

it('組織トップで ?work=（貸切で遊ぶで選んだ作品）を付け外ししても別の画面とみなさない＝上へ戻さない（えいきち 2026-12-09）', () => {
  expect(isNavigationChange('/queens-waltz', '/queens-waltz', '?work=akatuki-ningyo')).toBe(false)
  expect(isNavigationChange('/queens-waltz', '/queens-waltz', '')).toBe(false)
  expect(isNavigationChange('/queens-waltz', '/queens-waltz/catalog', '')).toBe(true)
})
