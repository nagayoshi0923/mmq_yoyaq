/**
 * 店舗ページ（#1361）
 * @path /{組織}/store/{店舗ID}
 *
 * 店舗名・団体・住所・アクセス・エリア。公演の日程と予約は組織トップのスケジュールへ（「公演を見る」）。
 * 検索・AI 向けの本文（作品・直近の公演）は事前描画（api/seo.ts の kind=store）に出す。
 */
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { PageBar } from '@/components/renewal/PageBar'
import { MMQ_RED } from '@/components/renewal/fonts'
import { usePageMeta } from '@/hooks/usePageMeta'
import { areaPath, storePagePath } from '@/lib/storeArea'
import { fetchStoreList, STORE_LIST_QUERY_KEY } from './StoreListPage'

export function StoreDetailPage({ organizationSlug, storeId }: { organizationSlug: string; storeId: string }) {
  const navigate = useNavigate()
  const { data, isLoading, isError } = useQuery({ queryKey: STORE_LIST_QUERY_KEY, queryFn: fetchStoreList, staleTime: 5 * 60_000 })
  const store = data?.items.find(item => item.id === storeId && item.organizationSlug === organizationSlug) ?? null
  usePageMeta({
    title: store ? `${store.name === store.organizationName ? store.name : `${store.name}（${store.organizationName}）`} | マーダーミステリー公演予約 | MMQ` : '店舗 | MMQ',
    description: store ? `${store.organizationName}の${store.name}のマーダーミステリー公演の日程と空席。` : undefined,
    canonicalPath: storePagePath(organizationSlug, storeId),
    noindex: !isLoading && !store,
  })

  return (
    <PublicLayout>
      <div className="min-h-screen bg-[#f4f4f2] pb-8">
        <PageBar title={store?.name ?? '店舗'} onBack={() => (window.history.length > 1 ? navigate(-1) : navigate('/stores'))} />
        <div className="mx-auto max-w-lg space-y-3 px-3 py-3">
          {isLoading && <p className="py-10 text-center text-sm text-muted-foreground">読み込み中...</p>}
          {isError && <p className="py-10 text-center text-sm text-muted-foreground">店舗を読み込めませんでした。時間をおいてもう一度お試しください。</p>}
          {!isLoading && !isError && !store && (
            <section className="border border-gray-200 bg-white px-4 py-5 text-sm">
              <p>この店舗は見つかりませんでした。</p>
              <Link to="/stores" className="mt-3 inline-block underline underline-offset-4">店舗一覧へ ›</Link>
            </section>
          )}
          {store && (
            <>
              <section className="border border-gray-200 bg-white px-4 py-5" data-testid="store-detail">
                <h1 className="text-xl font-bold">{store.name}</h1>
                <dl className="mt-3 divide-y divide-gray-200 border-y border-gray-200 text-sm">
                  <div className="flex gap-4 py-3"><dt className="w-20 shrink-0 text-muted-foreground">団体</dt><dd><Link to={`/${store.organizationSlug}`} className="underline underline-offset-4">{store.organizationName}</Link></dd></div>
                  {store.address && <div className="flex gap-4 py-3"><dt className="w-20 shrink-0 text-muted-foreground">住所</dt><dd>{store.prefecture ?? ''}{store.address}</dd></div>}
                  {store.accessInfo && <div className="flex gap-4 py-3"><dt className="w-20 shrink-0 text-muted-foreground">アクセス</dt><dd className="whitespace-pre-line">{store.accessInfo}</dd></div>}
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
              </section>
              <section className="space-y-3 border border-gray-200 bg-white px-4 py-5">
                <Link to={`/${store.organizationSlug}#results`} className="flex h-[52px] w-full items-center justify-center text-base font-bold text-white" style={{ backgroundColor: MMQ_RED }}>
                  公演を見る
                </Link>
                <Link to={`/org/${store.organizationSlug}/contact`} className="flex h-[50px] w-full items-center justify-center border border-gray-300 bg-white text-base">
                  問い合わせる
                </Link>
              </section>
            </>
          )}
        </div>
      </div>
    </PublicLayout>
  )
}
