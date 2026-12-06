import { ScenarioCardImage } from '@/components/public-top/ScenarioCardImage'

/** 帯に出す作品の情報（作品ページで、上の作品画像・名前が画面から外れたときに出す） */
export interface PageBarWork {
  title: string
  imageUrl?: string | null
  /** 名前の下に小さく出す一行（例: 4〜6人・3時間） */
  sub?: string | null
}

/**
 * 画面の上に固定する「‹ 画面名」の帯。‹ は前の画面に戻る（読み込み中・エラーでも同じ形）。
 * work を渡すと、画面名の代わりに作品の画像と名前を出す
 * （2026-12-07 えいきち「スクロールしたら何の作品かわからなくなる」）。
 */
export function PageBar({ title, onBack, work }: { title: string; onBack: () => void; work?: PageBarWork | null }) {
  return (
    <div className="below-site-header sticky z-20 border-b border-gray-200 bg-white">
      <div className="mx-auto flex h-12 max-w-4xl items-center gap-2 px-2">
        <button type="button" onClick={onBack} aria-label="戻る" className="flex h-10 w-10 shrink-0 items-center justify-center text-xl" data-testid="back">‹</button>
        {work ? (
          <div className="flex min-w-0 items-center gap-2.5" data-testid="page-bar-work">
            <span className="h-10 w-8 shrink-0 overflow-hidden bg-gray-200" aria-hidden="true">
              <ScenarioCardImage src={work.imageUrl} alt="" className="h-full w-full" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold leading-tight">{work.title}</h1>
              {work.sub && <p className="truncate text-xs leading-tight text-muted-foreground">{work.sub}</p>}
            </div>
          </div>
        ) : (
          <h1 className="text-base font-bold">{title}</h1>
        )}
      </div>
    </div>
  )
}
