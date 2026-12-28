/**
 * 店舗ページ（#1361。本番の見た目＝参加店舗一覧と同じ作り）
 * @path /{組織}/store/{店舗ID}
 *
 * 店舗名・団体・住所・アクセス・エリア。公演の日程と予約は組織トップのスケジュールへ（「公演を見る」）。
 * 検索・AI 向けの本文（作品・直近の公演）は事前描画（api/seo.ts の kind=store）に出す。
 */
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ChevronRight, Mail, Store } from 'lucide-react'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { MYPAGE_THEME as THEME } from '@/lib/theme'
import { usePageMeta } from '@/hooks/usePageMeta'
import { areaPath, storePagePath } from '@/lib/storeArea'
import { fetchStoreList, STORE_LIST_QUERY_KEY } from './StoreListPage'

export function StoreDetailPage({ organizationSlug, storeId }: { organizationSlug: string; storeId: string }) {
  const { data, isLoading, isError } = useQuery({ queryKey: STORE_LIST_QUERY_KEY, queryFn: fetchStoreList, staleTime: 5 * 60_000 })
  const store = data?.items.find(item => item.id === storeId && item.organizationSlug === organizationSlug) ?? null
  usePageMeta({
    title: store ? `${store.name}（${store.organizationName}） | マーダーミステリー公演予約 | MMQ` : '店舗 | MMQ',
    description: store ? `${store.organizationName}の${store.name}のマーダーミステリー公演の日程と空席。` : undefined,
    canonicalPath: storePagePath(organizationSlug, storeId),
    noindex: !isLoading && !store,
  })

  return (
    <PublicLayout headerWidthClassName="max-w-6xl px-4">
      <section className="relative overflow-hidden py-12" style={{ backgroundColor: THEME.primary }}>
        <div
          className="absolute top-0 right-0 w-48 h-48 opacity-20"
          style={{ background: `radial-gradient(circle at center, ${THEME.accent} 0%, transparent 70%)`, transform: 'translate(30%, -30%)' }}
        />
        <div className="max-w-6xl mx-auto px-4 relative">
          <div className="flex items-center gap-2 text-white/80 text-sm mb-2">
            <Link to="/" className="hover:text-white transition-colors">ホーム</Link>
            <ChevronRight className="w-4 h-4" />
            <Link to="/stores" className="hover:text-white transition-colors">参加店舗一覧</Link>
            {store && <><ChevronRight className="w-4 h-4" /><span>{store.name}</span></>}
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-3">
            <Store className="w-8 h-8" />
            {store?.name ?? '店舗'}
          </h1>
          {store && store.organizationName !== store.name && <p className="text-white/80 mt-2">{store.organizationName}</p>}
        </div>
      </section>

      <section className="max-w-3xl mx-auto px-4 py-8">
        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="animate-spin h-8 w-8 border-4 border-t-transparent" style={{ borderColor: `${THEME.primary} transparent ${THEME.primary} ${THEME.primary}` }} />
          </div>
        ) : isError ? (
          <div className="text-center py-12 text-muted-foreground">店舗を読み込めませんでした。時間をおいてもう一度お試しください。</div>
        ) : !store ? (
          <div className="bg-white border border-gray-200 p-5 text-sm">
            <p>この店舗は見つかりませんでした。</p>
            <Link to="/stores" className="mt-3 inline-block underline underline-offset-4">参加店舗一覧へ</Link>
          </div>
        ) : (
          <div className="bg-white border border-gray-200" data-testid="store-detail">
            <dl className="divide-y divide-gray-200 px-5 text-sm">
              <div className="flex gap-4 py-3">
                <dt className="w-20 shrink-0 text-muted-foreground">団体</dt>
                <dd><Link to={`/${store.organizationSlug}`} className="underline underline-offset-4">{store.organizationName}</Link></dd>
              </div>
              {store.address && (
                <div className="flex gap-4 py-3"><dt className="w-20 shrink-0 text-muted-foreground">住所</dt><dd>{store.address}</dd></div>
              )}
              {store.accessInfo && (
                <div className="flex gap-4 py-3"><dt className="w-20 shrink-0 text-muted-foreground">アクセス</dt><dd className="whitespace-pre-line">{store.accessInfo}</dd></div>
              )}
              {store.prefecture && (
                <div className="flex gap-4 py-3">
                  <dt className="w-20 shrink-0 text-muted-foreground">エリア</dt>
                  <dd>
                    <Link to={areaPath(store.prefecture)} className="underline underline-offset-4">{store.prefecture}</Link>
                    {store.city && <> › <Link to={areaPath(store.prefecture, store.city)} className="underline underline-offset-4">{store.city}</Link></>}
                  </dd>
                </div>
              )}
            </dl>
            <div className="flex gap-3 border-t p-5">
              <Link
                to={`/${store.organizationSlug}`}
                className="flex-1 min-h-11 py-2 text-center text-sm font-medium text-white transition-colors hover:opacity-90 flex items-center justify-center gap-2"
                style={{ backgroundColor: THEME.primary }}
              >
                公演を見る
                <ChevronRight className="w-4 h-4" />
              </Link>
              <Link
                to={`/org/${store.organizationSlug}/contact`}
                className="flex-1 min-h-11 py-2 text-center text-sm font-medium border transition-colors hover:bg-muted flex items-center justify-center gap-2"
              >
                <Mail className="w-4 h-4" aria-hidden="true" />
                問い合わせる
              </Link>
            </div>
          </div>
        )}
      </section>
    </PublicLayout>
  )
}
