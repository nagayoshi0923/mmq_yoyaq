import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatJstMonthDay } from '@/utils/jstDate'
import { resizedImageUrl, resizedSrcSet, type FeaturedHeroItem } from './featuredHero'

/**
 * 画像の枠: スマホは正方形（任天堂のスマホ表示に近い）、PC は画面の端から端まで・高さ 595px まで（任天堂のトップ 1440 幅で 1440×595 に合わせた）
 */
const FRAME = 'aspect-square w-full sm:aspect-auto sm:h-[min(41.3vw,595px)]'
/** 自動で次の作品へ進む間隔 */
const AUTO_ADVANCE_MS = 6000
/** 縮めた画像が読めなかったら原寸へ戻す <img> */
function ResizedImage({ url, width, srcSet, sizes, className, eager }: { url: string; width: number; srcSet?: string; sizes?: string; className: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false)
  return (
    <img
      src={failed ? url : resizedImageUrl(url, width)}
      srcSet={failed ? undefined : srcSet}
      sizes={failed ? undefined : sizes}
      alt=""
      className={className}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  )
}

/**
 * 絵の動かし方（えいきち 2026-12-29「静止画じゃなくて、少しKVが動いてる感じ」）。見比べのため 3 種類。
 * - zoom: 絵全体がゆっくり寄る
 * - depth: 手前の絵と奥のぼかしが逆向きに流れて奥行きが出る
 * - light: ゆっくり寄る＋光の筋と光の粒がうっすら漂う
 * 確認サイトで ?hero-motion=zoom|depth|light|off で切り替えられる。動きを減らす設定の端末では動かさない（motion-safe）。
 */
export type HeroMotion = 'zoom' | 'depth' | 'light' | 'off'
export const DEFAULT_HERO_MOTION: HeroMotion = 'zoom'

function readHeroMotion(): HeroMotion {
  if (typeof window === 'undefined') return DEFAULT_HERO_MOTION
  const v = new URLSearchParams(window.location.search).get('hero-motion')
  return v === 'zoom' || v === 'depth' || v === 'light' || v === 'off' ? v : DEFAULT_HERO_MOTION
}

/** 光の粒（位置・大きさ・速さは固定。毎回同じ見え方にする） */
const PARTICLES = [
  { left: 8, bottom: 10, size: 4, d: 7, delay: 0, dx: 14, o: 0.7 },
  { left: 18, bottom: 30, size: 3, d: 9, delay: 2.5, dx: -10, o: 0.6 },
  { left: 27, bottom: 5, size: 5, d: 8, delay: 1.2, dx: 18, o: 0.5 },
  { left: 39, bottom: 22, size: 3, d: 10, delay: 4, dx: 8, o: 0.7 },
  { left: 48, bottom: 12, size: 4, d: 7.5, delay: 0.6, dx: -16, o: 0.6 },
  { left: 57, bottom: 35, size: 2, d: 9, delay: 3.2, dx: 10, o: 0.8 },
  { left: 66, bottom: 8, size: 5, d: 8.5, delay: 1.8, dx: -12, o: 0.5 },
  { left: 74, bottom: 26, size: 3, d: 7, delay: 5, dx: 14, o: 0.7 },
  { left: 83, bottom: 14, size: 4, d: 9.5, delay: 2, dx: -8, o: 0.6 },
  { left: 92, bottom: 32, size: 3, d: 8, delay: 3.8, dx: 12, o: 0.7 },
]

function LightLayer() {
  return (
    <div className="pointer-events-none absolute inset-0 hidden overflow-hidden mix-blend-screen motion-safe:block" aria-hidden data-testid="featured-hero-light">
      <div className="absolute -inset-y-1/4 left-0 w-full animate-hero-light-sweep bg-gradient-to-r from-transparent via-white/20 to-transparent blur-2xl" />
      {PARTICLES.map((p, i) => (
        <span
          key={i}
          className="absolute animate-hero-float rounded-full bg-amber-100 shadow-[0_0_8px_2px_rgba(255,236,190,0.7)]"
          style={{
            left: `${p.left}%`,
            bottom: `${p.bottom}%`,
            width: p.size,
            height: p.size,
            opacity: 0,
            ['--d' as string]: `${p.d}s`,
            ['--delay' as string]: `${p.delay}s`,
            ['--dx' as string]: `${p.dx}px`,
            ['--o' as string]: String(p.o),
          }}
        />
      ))}
    </div>
  )
}

function nextLine(item: FeaturedHeroItem): string {
  const { date, startTime, storeName, seats } = item.next
  return `次の公演 ${formatJstMonthDay(date, true)} ${startTime.slice(0, 5)}〜 ${storeName}・残り${seats}席`
}

/**
 * MMQ 全体トップのいちばん上の大きな作品画像（任天堂のトップを参考に。えいきち 2026-12-26）。
 * 作品は featuredHero.ts の pickFeaturedHero が週1回（月曜）自動で選ぶ。
 * - 画像は縦長・横長どちらでも切れないよう枠に収め、余白は同じ画像をぼかして埋める。
 * - 6 秒ごとに次へ（重ねてふわっと入れ替え、絵はゆっくり動く）。指で左右に払う・下の小さな画像を押すで切り替え。触っている間・別タブの間は止める。
 *   動きを減らす設定の端末では自動で進めない。
 * - 画像は端末の幅に合わせて縮めたものを配る（srcset）。
 */
export function FeaturedHero({ items, loading }: { items: FeaturedHeroItem[]; loading?: boolean }) {
  // prev: ひとつ前の作品。流れて出ていく間も動きを止めず、拡大が急に戻って見えないようにする
  const [{ index, prev }, setPos] = useState({ index: 0, prev: -1 })
  const [paused, setPaused] = useState(false)
  const [motion] = useState<HeroMotion>(readHeroMotion)
  const touchX = useRef<number | null>(null)
  const count = items.length
  const current = count > 0 ? Math.min(index, count - 1) : 0

  const go = useCallback(
    (i: number) => setPos((p) => {
      const next = ((i % count) + count) % count
      return next === p.index ? p : { index: next, prev: p.index }
    }),
    [count],
  )

  useEffect(() => {
    if (count <= 1 || paused) return
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const t = window.setTimeout(() => {
      if (document.visibilityState === 'visible') go(current + 1)
    }, AUTO_ADVANCE_MS)
    return () => window.clearTimeout(t)
  }, [count, paused, current, go])

  if (count === 0) {
    if (!loading) return null
    return <section aria-hidden className="bg-[#1f2a2e]"><div className={`${FRAME} animate-pulse bg-white/5`} /></section>
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="おすすめの作品"
      className="bg-[#1f2a2e] text-white"
      data-testid="featured-hero"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div
        className={`relative overflow-hidden ${FRAME}`}
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; setPaused(true) }}
        onTouchEnd={(e) => {
          const start = touchX.current
          touchX.current = null
          setPaused(false)
          if (start === null) return
          const dx = e.changedTouches[0].clientX - start
          if (Math.abs(dx) > 40) go(current + (dx < 0 ? 1 : -1))
        }}
      >
        {/* 切り替えは横に流さず、重ねてふわっと入れ替える（えいきち 2026-12-29「スライド式じゃないほうがいい」） */}
        <div className="relative h-full">
          {items.map((item, i) => {
            const active = i === current
            const moving = active || i === prev
            const frontMotion = !moving || motion === 'off' ? '' : motion === 'depth' ? 'motion-safe:animate-hero-depth-front' : 'motion-safe:animate-hero-zoom'
            const backMotion = moving && motion === 'depth' ? 'motion-safe:animate-hero-depth-back' : ''
            return (
            <Link
              key={item.scenarioId}
              to={item.path}
              className={`absolute inset-0 block overflow-hidden transition-opacity duration-1000 ease-in-out motion-reduce:transition-none ${active ? 'z-10 opacity-100' : 'z-0 opacity-0'}`}
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${count}: ${item.title}`}
              aria-hidden={i !== current}
              tabIndex={i === current ? 0 : -1}
              data-testid="featured-hero-slide"
            >
              {/* 余白を埋める、同じ画像のぼかし（小さい画像で足りる） */}
              <ResizedImage url={item.imageUrl} width={160} className={`absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-2xl will-change-transform ${backMotion}`} eager={i === 0} />
              <ResizedImage
                url={item.imageUrl}
                width={960}
                srcSet={resizedSrcSet(item.imageUrl)}
                sizes="100vw"
                className={`absolute inset-0 h-full w-full object-contain will-change-transform ${frontMotion}`}
                eager={i === 0}
              />
              {active && motion === 'light' && <LightLayer />}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent pb-3 pt-10 sm:pb-5 sm:pt-16">
                <div className="mx-auto max-w-[1200px] px-3.5 sm:px-4">
                {item.isNew && <span className="mb-1 inline-block bg-[#E60012] px-1.5 py-0.5 text-xs font-bold leading-none">新作</span>}
                <h2 className="text-lg font-bold leading-snug drop-shadow sm:text-2xl">{item.title}</h2>
                <div className="mt-1 flex items-end justify-between gap-3">
                  <p className="min-w-0 text-xs opacity-90 sm:text-sm">{nextLine(item)}</p>
                  <span className="shrink-0 bg-white px-3 py-1.5 text-xs font-bold text-[#1f2a2e] sm:text-sm">公演を見る</span>
                </div>
                </div>
              </div>
            </Link>
            )
          })}
        </div>
        {count > 1 && (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 mx-auto flex max-w-[1200px] gap-1 px-3.5 pt-2 sm:px-4" aria-hidden>
            {items.map((item, i) => (
              <span key={item.scenarioId} className={`h-0.5 flex-1 ${i === current ? 'bg-white' : 'bg-white/35'}`} />
            ))}
          </div>
        )}
      </div>
      {count > 1 && (
        <div className="mx-auto flex max-w-[1200px] justify-center gap-2 overflow-x-auto px-3.5 py-2 scroll-row" role="group" aria-label="作品を選ぶ">
          {items.map((item, i) => (
            <button
              key={item.scenarioId}
              type="button"
              onClick={() => go(i)}
              aria-label={item.title}
              aria-current={i === current}
              className={`relative h-12 w-12 shrink-0 overflow-hidden border-2 ${i === current ? 'border-white' : 'border-transparent opacity-60 hover:opacity-100'}`}
              data-testid="featured-hero-thumb"
            >
              <ResizedImage url={item.imageUrl} width={120} className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
