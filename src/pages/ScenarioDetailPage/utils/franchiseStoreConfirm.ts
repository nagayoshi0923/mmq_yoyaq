/**
 * 貸切リクエストへ進む前に「埼玉大宮店（フランチャイズ店）が希望店舗に入っています」と確かめる対象の店舗。
 * 2026-12-17 えいきち指示「埼玉が選択に入ってる場合、貸切リクエストボタンを押した時にチェックウィンドウ出して」。
 * 選べる店舗がフランチャイズ店だけの組織（札幌店など）では毎回出ても意味が無いので出さない。
 */
type StoreLike = { id: string; ownership_type?: string | null }

export function franchiseStoresToConfirm<T extends StoreLike>(selectableStores: T[], selectedStoreIds: string[]): T[] {
  const hasNonFranchise = selectableStores.some((s) => s.ownership_type !== 'franchise')
  if (!hasNonFranchise) return []
  return selectableStores.filter((s) => s.ownership_type === 'franchise' && selectedStoreIds.includes(s.id))
}
