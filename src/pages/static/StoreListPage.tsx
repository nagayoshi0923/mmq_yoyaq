/**
 * 参加店舗一覧ページ（店舗ごと・地域ごと）
 * @path /stores（エリアページ /area/{都道府県}/{区市町村} も同じ画面で絞り込む。#1361）
 */
import { logger } from '@/utils/logger'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { MYPAGE_THEME as THEME } from '@/lib/theme'
import { ChevronRight, Mail, MapPin, Store } from 'lucide-react'
import { Link } from 'react-router-dom'
import { publicPageReadApi } from '@/lib/api/publicPageReadApi'
import { publicBookingListReadApi } from '@/lib/api/publicBookingReadApi'
import { isPublicRegularStore, shortPrefecture, storeDisplayName, storePrefecture } from '@/lib/publicStoreName'
import { areaPath, cityOfAddress, storePagePath } from '@/lib/storeArea'
import { usePageMeta } from '@/hooks/usePageMeta'

type OrganizationRow = { id: string; slug: string; name: string; logo_url?: string | null }
type StoreRow = Parameters<typeof isPublicRegularStore>[0] & Parameters<typeof storePrefecture>[0] & Parameters<typeof storeDisplayName>[0] & {
  id: string
  organization_id?: string | null
  access_info?: string | null
}

export interface StoreListItem {
  id: string
  name: string
  organizationName: string
  organizationSlug: string
  address: string | null
  prefecture: string | null
  /** 区市町村（エリアページの絞り込み。#1361） */
  city: string | null
  accessInfo: string | null
}

/**
 * 公開中の店舗を、店舗の多い都道府県から順に並べる（同じ都道府県の中は組織名・表示順）。
 * 2026-12-07 えいきち「今の本番のデザインのまま解決できないのか」: 団体が並ぶだけだった一覧を、店舗ごと・地域ごとにした。
 */
export function buildStoreList(orgs: readonly OrganizationRow[], stores: readonly StoreRow[]): { items: StoreListItem[]; prefectures: string[] } {
  const orgById = new Map(orgs.map(o => [o.id, o]))
  const items: StoreListItem[] = []
  for (const store of stores) {
    const org = store.organization_id ? orgById.get(store.organization_id) : undefined
    if (!org || !isPublicRegularStore(store)) continue
    items.push({
      id: store.id,
      name: storeDisplayName(store, { organizationName: org.name }),
      organizationName: org.name,
      organizationSlug: org.slug,
      address: store.address?.trim() || null,
      prefecture: storePrefecture(store),
      city: cityOfAddress(store.address, storePrefecture(store)),
      accessInfo: store.access_info?.trim() || null,
    })
  }
  const count = new Map<string, number>()
  for (const item of items) count.set(item.prefecture ?? 'その他', (count.get(item.prefecture ?? 'その他') ?? 0) + 1)
  const prefectures = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p)
  const order = new Map(prefectures.map((p, i) => [p, i]))
  items.sort((a, b) =>
    (order.get(a.prefecture ?? 'その他')! - order.get(b.prefecture ?? 'その他')!)
    || a.organizationName.localeCompare(b.organizationName, 'ja'))
  return { items, prefectures }
}

export const STORE_LIST_QUERY_KEY = ['public-store-list'] as const

export async function fetchStoreList() {
  const [orgResult, storeResult] = await Promise.all([
    publicPageReadApi.listActiveOrganizations(),
    publicBookingListReadApi.listPublicStores(null),
  ])
  if (orgResult.error) throw orgResult.error
  if (storeResult.error) {
    logger.error('店舗一覧: 店舗の取得に失敗', storeResult.error)
    throw storeResult.error
  }
  return buildStoreList((orgResult.data ?? []) as OrganizationRow[], (storeResult.data ?? []) as StoreRow[])
}

/** エリアページ（/area/{都道府県}/{区市町村}）では、そのエリアの店舗だけを出す（#1361） */
export function StoreListPage({ areaPrefecture = null, areaCity = null }: { areaPrefecture?: string | null; areaCity?: string | null } = {}) {
  const [area, setArea] = useState<string | null>(areaPrefecture)
  const { data, isLoading: loading, isError } = useQuery({ queryKey: STORE_LIST_QUERY_KEY, queryFn: fetchStoreList, staleTime: 5 * 60_000 })
  const groups = useMemo(() => (data?.prefectures ?? [])
    .filter(p => !area || p === area)
    .map(p => ({ prefecture: p, items: (data?.items ?? []).filter(i => (i.prefecture ?? 'その他') === p && (!areaCity || i.city === areaCity)) }))
    .filter(g => g.items.length > 0), [data, area, areaCity])
  const areaName = areaPrefecture ? `${areaPrefecture}${areaCity ?? ''}` : null
  usePageMeta({
    title: areaName ? `${areaName}のマーダーミステリー店舗 | MMQ` : '参加店舗一覧 | MMQ',
    description: areaName ? `${areaName}でマーダーミステリーを遊べる店舗と公演の日程。MMQで予約できます。` : undefined,
    canonicalPath: areaPrefecture ? areaPath(areaPrefecture, areaCity) : '/stores',
  })

  return (
    <PublicLayout headerWidthClassName="max-w-6xl px-4">
      {/* ヒーロー */}
      <section 
        className="relative overflow-hidden py-12"
        style={{ backgroundColor: THEME.primary }}
      >
        <div 
          className="absolute top-0 right-0 w-48 h-48 opacity-20"
          style={{ 
            background: `radial-gradient(circle at center, ${THEME.accent} 0%, transparent 70%)`,
            transform: 'translate(30%, -30%)'
          }}
        />
        <div className="max-w-6xl mx-auto px-4 relative">
          <div className="flex items-center gap-2 text-white/80 text-sm mb-2">
            <Link to="/" className="hover:text-white transition-colors">ホーム</Link>
            <ChevronRight className="w-4 h-4" />
            {areaName ? <Link to="/stores" className="hover:text-white transition-colors">参加店舗一覧</Link> : <span>参加店舗一覧</span>}
            {areaName && <><ChevronRight className="w-4 h-4" /><span>{areaName}</span></>}
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-3">
            <Store className="w-8 h-8" />
            {areaName ? `${areaName}のマーダーミステリー店舗` : '参加店舗一覧'}
          </h1>
          <p className="text-white/80 mt-2">
            MMQで予約できるマーダーミステリー店舗
          </p>
        </div>
      </section>

      {/* 店舗リスト（地域ごと） */}
      <section className="max-w-6xl mx-auto px-4 py-8" data-testid="store-list">
        {!areaCity && (data?.prefectures.length ?? 0) > 1 && (
          <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="地域で絞る">
            {[null, ...data!.prefectures].map(p => {
              const on = area === p
              return (
                <button
                  key={p ?? 'all'}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setArea(on && p ? null : p)}
                  className={`min-h-9 border px-4 text-sm font-medium transition-colors ${on ? 'text-white' : 'bg-white hover:bg-muted'}`}
                  style={on ? { backgroundColor: THEME.primary, borderColor: THEME.primary } : undefined}
                >
                  {p === null ? 'すべての地域' : p === 'その他' ? p : shortPrefecture(p)}
                </button>
              )
            })}
          </div>
        )}
        {loading ? (
          <div className="flex justify-center py-12">
            <div
              className="animate-spin h-8 w-8 border-4 border-t-transparent"
              style={{ borderColor: `${THEME.primary} transparent ${THEME.primary} ${THEME.primary}` }}
            />
          </div>
        ) : isError ? (
          <div className="text-center py-12 text-muted-foreground">店舗を読み込めませんでした。時間をおいてもう一度お試しください。</div>
        ) : groups.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">該当する店舗がありません</div>
        ) : (
          <div className="space-y-8">
            {groups.map(group => (
              <div key={group.prefecture}>
                <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-foreground">
                  <MapPin className="h-5 w-5" style={{ color: THEME.primary }} aria-hidden="true" />
                  {group.prefecture === 'その他' ? group.prefecture : shortPrefecture(group.prefecture)}
                  <span className="text-sm font-normal text-muted-foreground">{group.items.length}店舗</span>
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {group.items.map(item => (
                    <div key={item.id} className="bg-white border border-gray-200" data-testid="store-list-item">
                      <div className="p-5">
                        <h3 className="text-lg font-bold text-foreground">
                          <Link to={storePagePath(item.organizationSlug, item.id)} className="hover:underline underline-offset-4">{item.name}</Link>
                        </h3>
                        {item.organizationName !== item.name && (
                          <p className="text-sm text-muted-foreground">{item.organizationName}</p>
                        )}
                        {item.address && <p className="mt-2 text-sm text-foreground">{item.address}</p>}
                        {item.prefecture && item.city && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            エリア: <Link to={areaPath(item.prefecture, item.city)} className="underline underline-offset-4 hover:text-foreground">{item.city}</Link>
                          </p>
                        )}
                        <div className="flex gap-3 pt-4 mt-4 border-t">
                          <Link
                            to={`/${item.organizationSlug}`}
                            className="flex-1 min-h-11 py-2 text-center text-sm font-medium text-white transition-colors hover:opacity-90 flex items-center justify-center gap-2"
                            style={{ backgroundColor: THEME.primary }}
                          >
                            公演を見る
                            <ChevronRight className="w-4 h-4" />
                          </Link>
                          {/* 店舗への連絡は問い合わせフォーム（電話番号は出さない。点検 2） */}
                          <Link
                            to={`/org/${item.organizationSlug}/contact`}
                            className="flex-1 min-h-11 py-2 text-center text-sm font-medium border transition-colors hover:bg-muted flex items-center justify-center gap-2"
                            data-testid="store-list-contact"
                          >
                            <Mail className="w-4 h-4" aria-hidden="true" />
                            問い合わせる
                          </Link>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 掲載のお問い合わせ */}
      <section className="bg-gray-50 py-12">
        <div className="max-w-4xl mx-auto px-4 text-center">
          <h2 className="text-xl font-bold text-gray-900 mb-4">
            MMQへの掲載について
          </h2>
          <p className="text-gray-600 mb-6">
            マーダーミステリー店舗の運営者様で、MMQへの掲載をご希望の方は<br />
            お気軽にお問い合わせください。
          </p>
          <Link to="/contact">
            <button
              className="px-8 py-3 text-white font-semibold transition-colors hover:opacity-90"
              style={{ backgroundColor: THEME.primary }}
            >
              お問い合わせ
            </button>
          </Link>
        </div>
      </section>
    </PublicLayout>
  )
}
