import { Link } from 'react-router-dom'
import { getOptimizedImageUrl } from '@/utils/imageUtils'
import type { PlatformOrganization } from '../hooks/platformTopData'

interface ParticipatingLogoStripProps {
  organizations: PlatformOrganization[]
}

/**
 * MMQ トップのヒーロー直下に、参加店舗（組織）のロゴを横一列に並べる帯（2026-12-26 社長指示）。
 * ロゴは組織設定「デザイン」で登録した logo_url。未登録の組織は名前の札で出す。
 * 押すとその組織の店舗トップ（/{slug}）へ。数が多いときは横にスクロール。
 */
export function ParticipatingLogoStrip({ organizations }: ParticipatingLogoStripProps) {
  if (organizations.length === 0) return null
  return (
    <section aria-label="参加店舗" className="border-b border-border bg-white" data-testid="participating-logo-strip">
      <div className="mx-auto flex max-w-4xl items-center gap-3 px-3.5 py-2.5 sm:px-4">
        <span className="shrink-0 text-xs font-bold text-muted-foreground">参加店舗</span>
        <ul className="-my-1 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-1 scroll-row">
          {organizations.map((o) => (
            <li key={o.id} className="shrink-0">
              <Link
                to={`/${o.slug}`}
                className="flex h-11 items-center gap-2 rounded-md border border-border bg-white px-2.5 hover:bg-muted/40"
                title={o.name}
              >
                {o.logo_url ? (
                  <img
                    src={getOptimizedImageUrl(o.logo_url, { width: 240, format: 'webp', quality: 85 }) || o.logo_url}
                    alt={o.name}
                    className="h-8 w-auto max-w-[140px] object-contain"
                    loading="lazy"
                  />
                ) : (
                  <>
                    <span className="flex h-7 w-7 items-center justify-center rounded bg-slate-800 text-sm font-bold text-white" aria-hidden>
                      {o.name.slice(0, 1)}
                    </span>
                    <span className="whitespace-nowrap text-sm font-bold">{o.name}</span>
                  </>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
