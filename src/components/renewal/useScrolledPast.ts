import { useEffect, useState } from 'react'

/**
 * 渡した要素が上の帯（MMQ 48px＋画面名 48px）の下に隠れたら true。
 * 作品ページで、作品の画像・名前が見えなくなったら上の帯に作品名を出すのに使う。
 * 使い方: const [setEl, past] = useScrolledPast(); <div ref={setEl}>…</div>
 */
export function useScrolledPast(topOffsetPx = 96) {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const [past, setPast] = useState(false)
  useEffect(() => {
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => setPast(!entry.isIntersecting && entry.boundingClientRect.top < topOffsetPx),
      { rootMargin: `-${topOffsetPx}px 0px 0px 0px` },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [el, topOffsetPx])
  return [setEl, past] as const
}
