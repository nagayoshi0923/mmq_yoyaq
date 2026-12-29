import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { getOptimizedImageUrl } from '@/utils/imageUtils'

interface TopHeroProps {
  name: string
  tagline: string
  /** 真ん中のボタンの文字（店舗トップ「店舗とアクセス」、全体トップ「参加店舗」） */
  accessLabel?: string
  backgroundColor: string
  headerImageUrl: string | null
  onFirstTime: () => void
  onAccess: () => void
  onPrivate: () => void
  /** 「カタログ」の行き先（全体トップは全体カタログ /scenario、店舗トップはその組織の /{org}/catalog） */
  catalogPath: string
  /**
   * エリアを選ぶ帯（全体トップだけ）。選んだエリアは下の「残りわずか」「空いている公演を探す」「参加店舗」と同じ条件。
   * 2026-12-09 えいきち「ヒーローにあるエリア選択、今のUIにも出したい（形をかえて）」
   */
  area?: { value: string | null; options: { value: string; label: string }[]; onChange: (value: string | null) => void }
  /**
   * 作品の検索欄（全体トップだけ）。入れた言葉でカタログを開く。
   * 2026-12-09 えいきち「MMQTOPの作品から探すは、ヒーローエリアにいれて」
   */
  scenarioSearchPath?: (keyword: string) => string
  /**
   * 見出しと一言を画面に出さない（全体トップで大きな作品画像を出したとき。えいきち 2026-12-26「ヒーローつけたらこの言葉いらないね」）。
   * 見出し（h1）は検索エンジンと読み上げのために残し、見た目だけ消す。
   */
  hideHeading?: boolean
  /** 中身の幅（既定 max-w-4xl。全体トップは任天堂に合わせて 1200px。えいきち 2026-12-26「画面幅が狭くない？」） */
  widthClassName?: string
}

const heroButton = 'inline-flex items-center justify-center rounded-md border border-white/40 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/20'

/**
 * トップの上の帯（見出し・一言・3 つのボタン）。店舗トップと MMQ 全体トップで共通（見本 Top.dc.html / TopMMQ.dc.html）。
 * 帯の中に検索フォームは置かない（2026-10-14 社長指摘: 探すは下の「空いている公演を探す」の枠で）。
 * 2026-10-23（QW-20261023-001、Figma 改善案 611-80）: 「貸切で遊ぶ」の隣に「カタログ」。
 * PC は 4 つを横一列、スマホは 2 列 × 2 行（下段が「貸切で遊ぶ」「カタログ」）。
 */
export function TopHero({ name, tagline, accessLabel = '店舗とアクセス', backgroundColor, headerImageUrl, onFirstTime, onAccess, onPrivate, catalogPath, area, scenarioSearchPath, hideHeading = false, widthClassName = 'max-w-4xl' }: TopHeroProps) {
  const navigate = useNavigate()
  const [keyword, setKeyword] = useState('')
  return (
    <section className="relative overflow-hidden text-white" style={{ backgroundColor }}>
      {headerImageUrl && (
        <>
          <img src={getOptimizedImageUrl(headerImageUrl, { width: 1200, format: 'webp', quality: 80 }) || headerImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-black/60" />
        </>
      )}
      <div className={`relative mx-auto ${widthClassName} px-3.5 pb-3.5 sm:px-4 ${hideHeading ? 'pt-3' : 'pt-4'}`}>
        <h1 className={hideHeading ? 'sr-only' : 'text-xl font-bold leading-snug'}>{name}</h1>
        {!hideHeading && <p className="mt-0.5 min-h-[1.25rem] text-sm opacity-85">{tagline}</p>}
        {area && area.options.length > 0 && (
          <div className={`${hideHeading ? '' : 'mt-2.5 '}flex items-center gap-2`} data-testid="top-hero-area">
            <span className="shrink-0 text-xs font-medium opacity-85">エリア</span>
            <div className="-mr-3.5 flex min-w-0 gap-1.5 overflow-x-auto pb-0.5 pr-3.5 scroll-row" role="group" aria-label="エリア">
              {[{ value: '', label: '全国' }, ...area.options].map((o) => {
                const selected = (area.value ?? '') === o.value
                return (
                  <button
                    key={o.value || 'all'}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => area.onChange(o.value || null)}
                    className={selected
                      ? 'shrink-0 border border-white bg-white px-3 py-1 text-xs font-bold'
                      : 'shrink-0 border border-white/40 bg-white/10 px-3 py-1 text-xs font-medium text-white hover:bg-white/20'}
                    style={selected ? { color: backgroundColor } : undefined}
                  >
                    {o.label}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {scenarioSearchPath && (
          <form
            role="search"
            className="mt-2.5 flex gap-1.5"
            data-testid="top-hero-search"
            onSubmit={(e) => {
              e.preventDefault()
              const q = keyword.trim()
              navigate(q ? scenarioSearchPath(q) : catalogPath)
            }}
          >
            <label className="flex min-w-0 flex-1 items-center gap-2 bg-white px-2.5 py-1.5 text-foreground">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <input
                type="text"
                enterKeyHint="search"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="作品名・作者で探す"
                aria-label="作品名・作者で探す"
                className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
              />
            </label>
            <button type="submit" className="shrink-0 border border-white px-3 text-sm font-bold text-white hover:bg-white/10">探す</button>
          </form>
        )}
        <div className="mt-2.5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" data-testid="top-hero-buttons">
          <button type="button" className={heroButton} onClick={onFirstTime}>はじめての方へ</button>
          <button type="button" className={heroButton} onClick={onAccess}>{accessLabel}</button>
          <button type="button" className={heroButton} onClick={onPrivate}>貸切で遊ぶ</button>
          <Link to={catalogPath} className={heroButton}>カタログ</Link>
        </div>
      </div>
    </section>
  )
}
