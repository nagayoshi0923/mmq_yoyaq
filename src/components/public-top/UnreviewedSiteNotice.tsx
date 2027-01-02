/**
 * 承認前（none / pending）・公開停止（suspended）の店のページに出す帯（2027-01-03 えいきち決定）
 *
 * 承認前の店のページはお客様にも見える。MMQ運営の確認前で、MMQトップや作品一覧には載っていないことを伝える。
 * 公開停止の店はお客様には見えない（スタッフ・運営の確認用の帯）。
 */

export function isBookingSiteUnreviewed(status: string | null | undefined): boolean {
  return status === 'none' || status === 'pending'
}

export function unreviewedSiteNoticeText(status: string | null | undefined, forStaff: boolean): string | null {
  if (status === 'suspended') {
    return 'この予約サイトはMMQ運営が公開を停止しています。お客様には表示されず、組織のスタッフにだけ見えています。'
  }
  if (!isBookingSiteUnreviewed(status)) return null
  if (forStaff) {
    return status === 'pending'
      ? 'この予約サイトはお客様に公開されています。MMQトップや作品一覧に載せる申請は、MMQ運営の確認待ちです。'
      : 'この予約サイトはお客様に公開されています。MMQトップや作品一覧に載せるには、設定 → 組織情報 から申請してください。'
  }
  return 'この店舗はMMQ運営の確認前のため、MMQトップや作品一覧にはまだ載っていません。ご予約はこの店舗との間で成立します。'
}

export function UnreviewedSiteNotice({ status, forStaff }: { status: string | null | undefined; forStaff: boolean }) {
  const text = unreviewedSiteNoticeText(status, forStaff)
  if (!text) return null
  return <div className="bg-amber-50 px-4 py-2 text-center text-sm text-amber-800" role="note">{text}</div>
}
