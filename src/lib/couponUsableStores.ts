/**
 * クーポンを使える店舗の表示（マイページのクーポン。2026-10-12 社長要望）。
 * クーポンは発行した組織（店舗グループ）の店舗でだけ使える。店舗名はお客様向けの名前（src/lib/publicStoreName.ts）。
 * 一覧に出す店舗は、臨時会場・休止中だけ除く（レンタルスペースも含める）。
 * お客様向けの文に「運営」の語は使わない（社長指示 2026-10-12）。
 * 例: 「クインズワルツの全店舗（東京・埼玉）」／対象店舗を絞ったクーポンは「クインズワルツ（高田馬場店・大久保店）」
 */
import {
  storeAreaLabel,
  storeDisplayName,
  type StoreAreaSource,
  type StoreCountSource,
  type StoreNameSource,
} from './publicStoreName.js'

export type CouponStoreSource = StoreNameSource & StoreCountSource & StoreAreaSource & { id: string }

/**
 * クーポンを使える場所として数えるか（臨時会場・休止中を除く）。
 * 店舗の status は active / temporarily_closed / closed（stores_status_check）。
 * 一時休業・閉鎖の店舗は数えない。status を読んでいない一覧（未設定）は営業中として扱う（#1071）。
 */
export function isCouponUsableStore(store: StoreCountSource): boolean {
  if (store.is_temporary) return false
  return !store.status || store.status === 'active'
}

/** 対象店舗の指定があるのに店舗が読めないときの表示（「全店舗」にしない。監査 C1） */
export const COUPON_USABLE_STORES_PENDING_LABEL = '利用できる店舗を確認中です'

export interface CouponUsableStores {
  /** 「クインズワルツの全店舗（東京・埼玉）」／絞ったクーポンは「クインズワルツ（高田馬場店・大久保店）」 */
  label: string
  /** 押すと開く店舗名の一覧（お客様向けの名前）。絞ったクーポンは label に並べるので空 */
  storeNames: string[]
}

/**
 * 店舗数は出さない（数え方の違いで予約サイトのトップの「N 店舗」と食い違うため。点検 33 の再発、2026-10-12）。
 * 全店舗で使えるクーポンは「○○の全店舗（地域）」とし、店舗名は押したときの一覧で見せる。
 */
export function couponUsableStores(
  organizationName: string | null | undefined,
  stores: readonly CouponStoreSource[],
  targetStoreIds?: readonly string[] | null,
): CouponUsableStores {
  const org = organizationName?.trim() || '発行した店舗グループ'
  const nameOf = (store: CouponStoreSource) => storeDisplayName(store, { organizationName })
  // 対象店舗の指定があるクーポンは「全店舗」にしない（監査 C1、2026-10-20）。
  // 指定した店舗が一覧から読めない（未読込・削除済み・他組織）ときは「確認中」と出す。
  if (targetStoreIds && targetStoreIds.length > 0) {
    const targets = stores.filter(store => targetStoreIds.includes(store.id))
    if (targets.length === 0) return { label: COUPON_USABLE_STORES_PENDING_LABEL, storeNames: [] }
    return { label: `${org}（${[...new Set(targets.map(nameOf))].join('・')}）`, storeNames: [] }
  }
  const usable = stores.filter(isCouponUsableStore)
  if (usable.length === 0) return { label: `${org}の店舗`, storeNames: [] }
  // 地域の文字は予約サイトのトップと同じ数え方（レンタルスペースは地域に足さない）
  const area = storeAreaLabel(usable)
  return {
    label: `${org}の全店舗${area ? `（${area}）` : ''}`,
    storeNames: [...new Set(usable.map(nameOf))],
  }
}
