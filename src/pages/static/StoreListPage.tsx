/**
 * 店舗一覧（Figma「プロトタイプ（スマホ全画面）」74:336）
 * @path /stores（エリアページ /area/{都道府県}/{区市町村} も同じ画面で絞り込む。#1361）
 *
 * MMQ に参加している組織の公開中の店舗を、都道府県ごとに並べる（地域のチップで絞る）。
 * 店舗の行は「店舗名」「組織名・住所」「公演を見る ›」（→ 組織トップの公演スケジュール）。
 * 公開中の店舗の基準は全体トップと同じ（isPublicRegularStore: 臨時・休止・事務所を除く）。
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { PageBar } from '@/components/renewal/PageBar'
import { RenewalChip } from '@/components/renewal/RenewalChip'
import { usePageMeta } from '@/hooks/usePageMeta'
import { publicPageReadApi } from '@/lib/api/publicPageReadApi'
import { publicBookingListReadApi } from '@/lib/api/publicBookingReadApi'
import { isPublicRegularStore, shortPrefecture, storeDisplayName, storePrefecture } from '@/lib/publicStoreName'
import { areaPath, cityOfAddress, storePagePath } from '@/lib/storeArea'
import { logger } from '@/utils/logger'

export interface StoreListItem {
  id: string
  name: string
  organizationName: string
  organizationSlug: string
  logoUrl: string | null
  address: string | null
  prefecture: string | null
  /** 区市町村（エリアページの絞り込み。#1361） */
  city: string | null
  accessInfo: string | null
}

type OrganizationRow = { id: string; slug: string; name: string; logo_url?: string | null }
type StoreRow = Parameters<typeof isPublicRegularStore>[0] & Parameters<typeof storePrefecture>[0] & Parameters<typeof storeDisplayName>[0] & {
  id: string
  organization_id?: string | null
  display_order?: number | null
  access_info?: string | null
}

/** 住所の都道府県を外した残り（「新宿区高田馬場4-2-31 …」） */
function addressWithoutPrefecture(address: string | null | undefined, prefecture: string | null): string | null {
  if (!address) return null
  const trimmed = address.trim()
  return prefecture && trimmed.startsWith(prefecture) ? trimmed.slice(prefecture.length) : trimmed
}

/** 公開中の店舗を、店舗の多い都道府県から順に並べる（同じ都道府県の中は組織名・表示順） */
export function buildStoreList(orgs: readonly OrganizationRow[], stores: readonly StoreRow[]): { items: StoreListItem[]; prefectures: string[] } {
  const orgById = new Map(orgs.map(o => [o.id, o]))
  const items: StoreListItem[] = []
  for (const store of stores) {
    const org = store.organization_id ? orgById.get(store.organization_id) : undefined
    if (!org || !isPublicRegularStore(store)) continue
    const prefecture = storePrefecture(store)
    items.push({
      id: store.id,
      name: storeDisplayName(store, { organizationName: org.name }),
      organizationName: org.name,
      organizationSlug: org.slug,
      logoUrl: org.logo_url ?? null,
      address: addressWithoutPrefecture(store.address, prefecture),
      prefecture,
      city: cityOfAddress(store.address, prefecture),
      accessInfo: store.access_info?.trim() || null,
    })
  }
  const count = new Map<string, number>()
  for (const item of items) {
    const key = item.prefecture ?? 'その他'
    count.set(key, (count.get(key) ?? 0) + 1)
  }
  const prefectures = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p)
  const order = new Map(prefectures.map((p, i) => [p, i]))
  items.sort((a, b) =>
    (order.get(a.prefecture ?? 'その他')! - order.get(b.prefecture ?? 'その他')!)
    || a.organizationName.localeCompare(b.organizationName, 'ja'))
  return { items, prefectures }
}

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
  return buildStoreList(orgResult.data ?? [], (storeResult.data ?? []) as StoreRow[])
}

export const STORE_LIST_QUERY_KEY = ['public-store-list'] as const

/** /area/{都道府県}/{区市町村} のエリアページ（#1361）。無ければ /stores の全店舗 */
export function StoreListPage({ areaPrefecture = null, areaCity = null }: { areaPrefecture?: string | null; areaCity?: string | null } = {}) {
  const place = areaPrefecture ? `${areaPrefecture}${areaCity ?? ''}` : null
  usePageMeta(place
    ? { title: `${place}のマーダーミステリー店舗・公演 | MMQ`, description: `${place}のマーダーミステリー（マダミス）店舗と公演スケジュール。`, canonicalPath: areaPath(areaPrefecture!, areaCity) }
    : { title: '店舗一覧 | MMQ', description: 'MMQ に参加しているマーダーミステリー店舗の一覧です。地域ごとに店舗と公演スケジュールを見られます。', canonicalPath: '/stores' })
  const navigate = useNavigate()
  const [area, setArea] = useState<string | null>(areaPrefecture)
  const { data, isLoading, isError } = useQuery({ queryKey: STORE_LIST_QUERY_KEY, queryFn: fetchStoreList, staleTime: 5 * 60_000 })

  const groups = useMemo(() => {
    const prefectures = (data?.prefectures ?? []).filter(p => !area || p === area)
    return prefectures
      .map(p => ({ prefecture: p, items: (data?.items ?? []).filter(i => (i.prefecture ?? 'その他') === p && (!areaCity || i.city === areaCity)) }))
      .filter(g => g.items.length > 0)
  }, [data, area, areaCity])

  return (
    <PublicLayout>
      <div className="min-h-screen bg-[#f4f4f2] pb-8">
        <PageBar title={place ? `${place}の店舗` : '店舗一覧'} onBack={() => (window.history.length > 1 ? navigate(-1) : navigate(place ? '/stores' : '/'))} />
        <div className="mx-auto max-w-lg space-y-3 px-3 py-3">
          <section className="border border-gray-200 bg-white px-4 py-5" data-testid="store-list">
            {(data?.prefectures.length ?? 0) > 1 && !areaCity && (
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scroll-row" role="group" aria-label="地域">
                <RenewalChip selected={area === null} onClick={() => setArea(null)}>すべての地域</RenewalChip>
                {data!.prefectures.map(p => (
                  <RenewalChip key={p} selected={area === p} onClick={() => setArea(area === p ? null : p)}>{p === 'その他' ? p : shortPrefecture(p)}</RenewalChip>
                ))}
              </div>
            )}
            {isLoading && <p className="py-10 text-center text-sm text-muted-foreground">読み込み中...</p>}
            {isError && <p className="py-10 text-center text-sm text-muted-foreground">店舗を読み込めませんでした。時間をおいてもう一度お試しください。</p>}
            {!isLoading && !isError && groups.length === 0 && (
              <p className="py-10 text-center text-sm text-muted-foreground">該当する店舗がありません</p>
            )}
            {groups.map(group => (
              <div key={group.prefecture} className="mt-5">
                <h2 className="text-sm font-bold text-muted-foreground">
                  {group.prefecture === 'その他' ? group.prefecture : <Link to={areaPath(group.prefecture)} className="hover:underline">{shortPrefecture(group.prefecture)}</Link>}
                </h2>
                <ul className="mt-1 divide-y divide-gray-200 border-b border-gray-200">
                  {group.items.map(item => (
                    <li key={item.id} className="flex items-center gap-3 py-4" data-testid="store-list-item">
                      {/* ロゴが無い店は箱を出さない（灰色の箱に文字だけだと作りかけに見える。2026-12-07 本番との見比べ） */}
                      {item.logoUrl && <img src={item.logoUrl} alt="" className="h-16 w-[86px] shrink-0 bg-[#d9d9d4] object-contain" />}
                      <div className="min-w-0 flex-1">
                        <Link to={storePagePath(item.organizationSlug, item.id)} className="block truncate text-base font-bold hover:underline" data-testid="store-list-detail">{item.name}</Link>
                        {item.organizationName !== item.name && <p className="truncate text-sm text-muted-foreground">{item.organizationName}</p>}
                        {/* 住所は途中で切らない（お客様が場所を確かめるため） */}
                        {item.address && <p className="text-sm text-muted-foreground">{item.prefecture && item.prefecture !== 'その他' ? item.prefecture : ''}{item.address}</p>}
                        <div className="mt-0.5 flex gap-4 text-sm">
                          <Link to={`/${item.organizationSlug}#results`} className="underline underline-offset-4">公演を見る ›</Link>
                          {/* 店舗への連絡は問い合わせフォーム（電話番号は出さない。点検 2） */}
                          <Link to={`/org/${item.organizationSlug}/contact`} className="text-muted-foreground underline underline-offset-4" data-testid="store-list-contact">問い合わせる</Link>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>

          <section className="border border-gray-200 bg-white px-4 py-5">
            <h2 className="text-lg font-bold">MMQへの掲載について</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">マーダーミステリー店舗の運営者様で、MMQへの掲載をご希望の方はお気軽にお問い合わせください。</p>
            <Link to="/contact" className="mt-3 flex h-[50px] w-full items-center justify-center border border-gray-300 bg-white text-base">お問い合わせ</Link>
          </section>
        </div>
      </div>
    </PublicLayout>
  )
}
