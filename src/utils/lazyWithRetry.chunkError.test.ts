import { describe, expect, it } from 'vitest'
import { isChunkLoadError } from './lazyWithRetry'

describe('isChunkLoadError', () => {
  it('デプロイ後に古いCSSを先読みできなかったエラーを読み込み失敗として扱う（Sentry MMQ-YOYAQ-4S / 3M）', () => {
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/ScenarioEditDialogV2-j974OZ8g.css'))).toBe(true)
  })

  it('従来の動的 import 失敗も引き続き読み込み失敗として扱う', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/X.js'))).toBe(true)
  })

  it('関係のないエラーは読み込み失敗として扱わない', () => {
    expect(isChunkLoadError(new TypeError("undefined is not an object (evaluating 's.result.createObjectStore')"))).toBe(false)
  })
})
