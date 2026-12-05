/**
 * 人数を変える（Figma「プロトタイプ（スマホ全画面）」74:737）。予約詳細から開く1画面。
 * 予約の内容 → − 人数 ＋ と変更前・変更後の合計 → 「この人数に変える」「やめる」。
 * 人数を減らせる期限は予約時に決まった変更期限に合わせる（点検 5、#1064）。
 * 「最大 N 人まで変更できます」は #1026 の表現を保つ。
 * クーポン割引のある予約は、サーバーが同じ条件のまま新しい人数で割引を付け直す（participant_change_keeps_coupon_v1）。
 */
import { Loader2 } from 'lucide-react'
import { PRICE_NOTE_CONFIRM } from '@/lib/priceNote'
import { PageBar } from '@/components/renewal/PageBar'
import { DETAIL_PAGE_BG, DetailRow, DetailRows, DetailSection, PRIMARY_BUTTON, SECONDARY_BUTTON } from './detailParts'

export interface ReservationSummaryRows {
  title: string
  /** 例「11/21(土) 9:30」 */
  datetimeLabel: string
  storeName: string | null
  participantCount: number
}

interface Props {
  summary: ReservationSummaryRows
  value: number
  onValueChange: (value: number) => void
  maxSelectableCount: number
  canDecrease: boolean
  /** 例「10/28(水) 19:00」 */
  decreaseDeadlineLabel: string | null
  unitPrice: number
  /** いまの合計（サーバー確定金額 final_price。割引後） */
  currentTotal?: number
  /** いまの割引額（0 なら割引なし） */
  currentDiscount?: number
  canSubmit: boolean
  isPending: boolean
  onConfirm: () => void
  onBack: () => void
}

const yen = (value: number) => `${value.toLocaleString()}円`

export function ReservationSummarySection({ summary }: { summary: ReservationSummaryRows }) {
  return (
    <DetailSection title="予約の内容" boxed>
      <DetailRows>
        <DetailRow label="作品">{summary.title}</DetailRow>
        <DetailRow label="日時">{summary.datetimeLabel || '-'}</DetailRow>
        {summary.storeName && <DetailRow label="店舗">{summary.storeName}</DetailRow>}
        <DetailRow label="人数">{summary.participantCount}人</DetailRow>
      </DetailRows>
    </DetailSection>
  )
}

export function ParticipantCountView({
  summary, value, onValueChange, maxSelectableCount, canDecrease, decreaseDeadlineLabel,
  unitPrice, currentTotal, currentDiscount = 0, canSubmit, isPending, onConfirm, onBack,
}: Props) {
  const currentCount = summary.participantCount
  const min = canDecrease ? 1 : Math.max(1, currentCount)
  const max = Math.max(min, maxSelectableCount)
  const remaining = Math.max(0, maxSelectableCount - currentCount)
  const currentAmount = currentTotal ?? unitPrice * currentCount
  return (
    <div className={`min-h-screen mypage-shell ${DETAIL_PAGE_BG}`} data-testid="participant-count-view">
      <PageBar title="人数を変える" onBack={onBack} />
      <div className="mx-auto max-w-lg space-y-3 py-3">
        <ReservationSummarySection summary={summary} />

        <DetailSection title="人数を変える" boxed>
          <div className="flex items-center justify-between gap-3 border-b border-gray-200 pb-4">
            <span className="text-base">参加人数</span>
            <div className="flex items-center">
              <button
                type="button"
                className="flex h-[42px] w-[42px] items-center justify-center border border-gray-300 text-lg disabled:opacity-30"
                onClick={() => onValueChange(Math.max(min, value - 1))}
                disabled={isPending || value <= min}
                aria-label="1人減らす"
              >−</button>
              <span className="w-16 text-center text-xl font-bold" aria-live="polite" data-testid="participant-count-value">{value}人</span>
              <button
                type="button"
                className="flex h-[42px] w-[42px] items-center justify-center border border-gray-300 text-lg disabled:opacity-30"
                onClick={() => onValueChange(Math.min(max, value + 1))}
                disabled={isPending || value >= max}
                aria-label="1人増やす"
              >＋</button>
            </div>
          </div>
          {unitPrice > 0 && (
            <DetailRows className="border-t-0" >
              <DetailRow label="変更前">{currentCount}人・合計 {yen(currentAmount)}</DetailRow>
              <DetailRow label="変更後" testId="participant-count-total">
                <span className="text-lg font-bold">{value}人・合計 {yen(unitPrice * value)}{currentDiscount > 0 ? '（割引前）' : ''}</span>
              </DetailRow>
            </DetailRows>
          )}
          <div className="mt-1 space-y-1.5 text-sm leading-relaxed text-muted-foreground">
            <p>
              最大{maxSelectableCount}人まで変更できます（この回の残りは{remaining}席です）。
              {canDecrease
                ? decreaseDeadlineLabel ? `減らすときは、${decreaseDeadlineLabel} までです。` : ''
                : <span className="text-amber-700">人数を減らせる期限{decreaseDeadlineLabel ? `（${decreaseDeadlineLabel}）` : ''}を過ぎたため、人数の追加のみできます。</span>}
            </p>
            {currentDiscount > 0 && (
              <p data-testid="participant-count-discount-note">
                ご利用中のクーポン割引（いまは −{yen(currentDiscount)}）は、変更後の人数で同じ条件のまま計算し直して差し引きます。クーポンの利用条件を満たさなくなる人数には変更できません。
              </p>
            )}
            {unitPrice > 0 && <p>{PRICE_NOTE_CONFIRM}</p>}
          </div>
        </DetailSection>

        <DetailSection boxed className="space-y-3">
          <button
            type="button"
            className={PRIMARY_BUTTON}
            onClick={onConfirm}
            disabled={!canSubmit || isPending || value === currentCount}
            data-testid="participant-count-confirm"
          >
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            {isPending ? '変更しています…' : 'この人数に変える'}
          </button>
          <button type="button" className={SECONDARY_BUTTON} onClick={onBack} disabled={isPending}>やめる</button>
        </DetailSection>
      </div>
    </div>
  )
}
