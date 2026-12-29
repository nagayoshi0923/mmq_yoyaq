// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useScheduleDayWindow } from './useScheduleDayWindow'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// @testing-library を入れていないので、最小限の renderHook を用意する
function renderHook<P, R>(hook: (props: P) => R, opts?: { initialProps: P }) {
  const result = { current: undefined as unknown as R }
  const host = document.createElement('div')
  const root = createRoot(host)
  function Probe({ p }: { p: P }) {
    result.current = hook(p)
    return null
  }
  act(() => root.render(<Probe p={opts?.initialProps as P} />))
  return {
    result,
    rerender: (p: P) => act(() => root.render(<Probe p={p} />)),
  }
}

const dates = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`)
const containerRef = { current: null }
const getRowCount = () => 7

describe('useScheduleDayWindow', () => {
  it('パソコン幅（無効）では全日を描く', () => {
    const { result } = renderHook((_: unknown) => useScheduleDayWindow({ containerRef, dates, getRowCount, enabled: false }))
    expect(dates.every(d => result.current.isDayRendered(d))).toBe(true)
    expect(result.current.isWindowed).toBe(false)
  })

  it('スマホ幅では、観測が始まるまで先頭の数日だけ描き、残りは見込みの高さの空行にする', () => {
    const { result } = renderHook((_: unknown) => useScheduleDayWindow({ containerRef, dates, getRowCount, enabled: true }))
    expect(result.current.isDayRendered('2026-12-01')).toBe(true)
    expect(result.current.isDayRendered('2026-12-04')).toBe(true)
    expect(result.current.isDayRendered('2026-12-05')).toBe(false)
    expect(result.current.isDayRendered('2026-12-31')).toBe(false)
    expect(result.current.getPlaceholderHeight('2026-12-31')).toBe(7 * 80)
  })

  it('月が変わって描く日が今の月に無くなったら、新しい月の先頭から描く', () => {
    const { result, rerender } = renderHook(
      ({ ds }: { ds: string[] }) => useScheduleDayWindow({ containerRef, dates: ds, getRowCount, enabled: true }),
      { initialProps: { ds: dates } }
    )
    const jan = dates.map(d => d.replace('2026-12', '2027-01'))
    rerender({ ds: jan })
    expect(result.current.isDayRendered('2027-01-01')).toBe(true)
    expect(result.current.isDayRendered('2027-01-20')).toBe(false)
  })
})
