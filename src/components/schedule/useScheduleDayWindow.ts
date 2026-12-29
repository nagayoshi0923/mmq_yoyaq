// スマホ幅のスケジュール表で「画面の近くの日だけ」中身を描くためのフック。
//
// 1か月分（日数×店舗数で200行超・部品1万5千個ほど）を全部描くと、スマホでは
// 指を置くたびにどこを触ったかの判定だけで数十ms止まり、スクロールが重くなる。
// 画面から離れた日は高さだけ合わせた空の行（プレースホルダー）にして部品数を減らす。
// パソコン幅では今まで通り全部描く（ページ内検索などをそのまま使えるように）。
import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'

const NARROW_QUERY = '(max-width: 767px)'
/** 画面の上下これだけ先まで中身を描いておく（px） */
const RENDER_MARGIN_PX = 1200
/** 最初に描く日数（観測が始まるまでのつなぎ） */
const INITIAL_DAYS = 4
/** 一度も描いていない行の高さの見込み（px） */
const FALLBACK_ROW_HEIGHT_PX = 80

function subscribeNarrow(onChange: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const mql = window.matchMedia(NARROW_QUERY)
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}

function getNarrow() {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(NARROW_QUERY).matches
}

export function useIsNarrowScreen() {
  return useSyncExternalStore(subscribeNarrow, getNarrow, () => false)
}

interface Options {
  /** 表の外枠（この中の tr[data-date] を観測する） */
  containerRef: React.RefObject<HTMLElement>
  /** 表示中の月の日付（YYYY-MM-DD）を上から順に */
  dates: string[]
  /** 日付ごとの行数（店舗数＋臨時会場数） */
  getRowCount: (date: string) => number
  /** false のときは全日を描く */
  enabled: boolean
}

export function useScheduleDayWindow({ containerRef, dates, getRowCount, enabled }: Options) {
  const [rendered, setRendered] = useState<Set<string>>(() => new Set(dates.slice(0, INITIAL_DAYS)))
  // 日付ごとの実測の高さ（行数が変わったら測り直すため行数も一緒に持つ）
  const heightsRef = useRef(new Map<string, { rows: number; height: number }>())
  const intersectingRef = useRef(new Map<Element, boolean>())
  const observerRef = useRef<IntersectionObserver | null>(null)
  // 切り替えの前後で画面上の位置を保つための目印（見えている最初の行）
  const anchorRef = useRef<{ el: Element; top: number } | null>(null)

  // 月が変わって、描く日が1日も今の月に無いときは先頭の数日から始める
  const effectiveRendered = (() => {
    if (!enabled) return null
    for (const d of dates) if (rendered.has(d)) return rendered
    return new Set(dates.slice(0, INITIAL_DAYS))
  })()

  const getScrollRoot = useCallback((): HTMLElement | null => {
    const el = containerRef.current
    return (el?.closest('[data-scroll-container]') as HTMLElement | null) ?? null
  }, [containerRef])

  const measureDay = useCallback((date: string) => {
    const container = containerRef.current
    if (!container) return
    const rows = container.querySelectorAll<HTMLElement>(`tr[data-date="${date}"]:not([data-day-placeholder])`)
    if (rows.length === 0) return
    const top = rows[0].getBoundingClientRect().top
    const bottom = rows[rows.length - 1].getBoundingClientRect().bottom
    if (bottom > top) heightsRef.current.set(date, { rows: rows.length, height: bottom - top })
  }, [containerRef])

  const recompute = useCallback(() => {
    const visible = new Set<string>()
    for (const [el, isIn] of intersectingRef.current) {
      if (!isIn) continue
      const d = (el as HTMLElement).dataset.date
      if (d) visible.add(d)
    }
    if (visible.size === 0) return
    // 描き足しは急がない更新として扱い、指の動き（スクロール）を優先させる
    startTransition(() => setRendered(prev => {
      if (prev.size === visible.size && [...visible].every(d => prev.has(d))) return prev
      // 外れる日は、プレースホルダーにする前に実際の高さを控える
      for (const d of prev) if (!visible.has(d)) measureDay(d)
      // 画面に見えている最初の行を目印にする
      const root = getScrollRoot()
      const container = containerRef.current
      if (root && container) {
        const rootTop = root.getBoundingClientRect().top
        // 空の行は入れ替わって消えるので、目印には実際に描いている行だけを使う
        const rows = container.querySelectorAll('tr[data-date]:not([data-day-placeholder])')
        for (const row of rows) {
          const r = row.getBoundingClientRect()
          if (r.bottom > rootTop) { anchorRef.current = { el: row, top: r.top }; break }
        }
      }
      return visible
    }))
  }, [containerRef, getScrollRoot, measureDay])

  // 観測を作る（スクロールする枠を基準に、上下に余白をとる）
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === 'undefined') return
    const intersecting = intersectingRef.current
    const io = new IntersectionObserver(entries => {
      for (const e of entries) intersectingRef.current.set(e.target, e.isIntersecting)
      recompute()
    }, { root: getScrollRoot(), rootMargin: `${RENDER_MARGIN_PX}px 0px` })
    observerRef.current = io
    return () => {
      io.disconnect()
      observerRef.current = null
      intersecting.clear()
    }
  }, [enabled, getScrollRoot, recompute])

  // 描き直しのたびに、いま表にある行を観測し直す
  useLayoutEffect(() => {
    const io = observerRef.current
    const container = containerRef.current
    if (!enabled || !io || !container) return
    const rows = new Set(container.querySelectorAll('tr[data-date]'))
    for (const el of [...intersectingRef.current.keys()]) {
      if (!rows.has(el)) { io.unobserve(el); intersectingRef.current.delete(el) }
    }
    for (const el of rows) {
      if (!intersectingRef.current.has(el)) { intersectingRef.current.set(el, false); io.observe(el) }
    }
  })

  // 切り替えでずれた分だけスクロール位置を戻す（画面がガクッと動かないように）
  useLayoutEffect(() => {
    const anchor = anchorRef.current
    anchorRef.current = null
    if (!anchor || !anchor.el.isConnected) return
    const diff = anchor.el.getBoundingClientRect().top - anchor.top
    if (Math.abs(diff) < 0.5) return
    const root = getScrollRoot()
    if (root) root.scrollTop += diff
  }, [rendered, getScrollRoot])

  const isDayRendered = useCallback(
    (date: string) => effectiveRendered === null || effectiveRendered.has(date),
    [effectiveRendered]
  )

  const getPlaceholderHeight = useCallback((date: string) => {
    const rows = getRowCount(date)
    const known = heightsRef.current.get(date)
    if (known && known.rows === rows) return known.height
    // 実測があれば1行あたりの平均で見込む
    let total = 0
    let count = 0
    for (const v of heightsRef.current.values()) { total += v.height; count += v.rows }
    const perRow = count > 0 ? total / count : FALLBACK_ROW_HEIGHT_PX
    return Math.round(perRow * rows)
  }, [getRowCount])

  return { isWindowed: enabled, isDayRendered, getPlaceholderHeight }
}
