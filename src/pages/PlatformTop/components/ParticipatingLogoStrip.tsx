import { Link } from 'react-router-dom'
import type { PlatformOrganization } from '../hooks/platformTopData'

interface ParticipatingLogoStripProps {
  organizations: PlatformOrganization[]
}

/**
 * MMQ トップのヒーロー直下に、参加店舗（組織）のロゴを小さな正方形で中央に 1 列に並べる（2026-12-26 社長指示、任天堂のトップを参考）。
 * ロゴは組織設定「デザイン」で登録した logo_url。未登録の組織は店名の札（同じ正方形）で出す。
 * 押すとその組織の店舗トップ（/{slug}）へ。並びきらないときは横にスクロール。下に細い区切り線。
 */
export function ParticipatingLogoStrip({ organizations }: ParticipatingLogoStripProps) {
  if (organizations.length === 0) return null
  return (
    <nav aria-label="参加店舗" className="border-b border-border bg-white" data-testid="participating-logo-strip">
      <div className="mx-auto max-w-[1200px] overflow-x-auto px-3.5 py-2.5 scroll-row sm:px-4">
        <ul className="mx-auto flex w-max gap-2">
          {organizations.map((o) => (
            <li key={o.id} className="shrink-0">
              <Link
                to={`/${o.slug}`}
                title={o.name}
                aria-label={o.name}
                className="block h-11 w-11 overflow-hidden rounded-md border border-border bg-white transition-opacity hover:opacity-80"
              >
                {o.logo_url ? (
                  <img src={o.logo_url} alt="" className="h-full w-full object-contain" loading="lazy" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center bg-slate-800 p-0.5 text-center text-[9px] font-bold leading-[1.15] text-white [overflow-wrap:anywhere]" aria-hidden>
                    <span className="line-clamp-3">{o.name}</span>
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}
