/**
 * 予約の取り消し（Figma「プロトタイプ（スマホ全画面）」74:779）。予約詳細から開く1画面。
 * 予約の内容 → 取り消すと（今の時点は無料・その後の料金の段）→ 理由（任意）・確認のチェック → 「予約を取り消す」「やめる」。
 * マイページから取り消せるのは無料の期間だけ（それを過ぎたら予約詳細に「店舗に問い合わせる」だけを出す）。
 */
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { PageBar } from '@/components/renewal/PageBar'
import { formatJstMonthDay, formatJstTime } from '@/utils/jstDate'
import { DANGER_BUTTON, DETAIL_PAGE_BG, DetailRow, DetailRows, DetailSection, SECONDARY_BUTTON } from './detailParts'
import { ReservationSummarySection, type ReservationSummaryRows } from './ParticipantCountView'

export const CANCEL_REASONS = ['予定が合わなくなった', '体調がすぐれない', '一緒に行く人の都合', '別の日に予約し直す', 'その他'] as const

export interface CancelFeeRow {
  /** 例「11/19 9:30〜11/20 9:30」「11/20 9:30 以降」 */
  label: string
  /** 料金の割合（%） */
  percentage: number
}

const HOUR_MS = 3600 * 1000

function shortAt(at: Date): string {
  return `${formatJstMonthDay(at)} ${formatJstTime(at)}`
}

/**
 * 「取り消すと」の料金の段。料金がかかり始める時刻（公演の N 時間前）ごとに1行、最後の段は「以降」。
 * 開演後・無断（hours_before が負）の段は最後の段と重なるので出さない。
 */
export function cancelFeeRows(
  performanceStart: Date | null,
  fees: readonly { hours_before: number; fee_percentage: number }[] | null | undefined,
): CancelFeeRow[] {
  if (!performanceStart || Number.isNaN(performanceStart.getTime())) return []
  const steps = (fees ?? [])
    .filter(fee => fee.hours_before >= 0 && fee.fee_percentage > 0)
    .sort((a, b) => b.hours_before - a.hours_before)
  return steps.map((step, index) => {
    const start = new Date(performanceStart.getTime() - step.hours_before * HOUR_MS)
    const next = steps[index + 1]
    const label = next
      ? `${shortAt(start)}〜${shortAt(new Date(performanceStart.getTime() - next.hours_before * HOUR_MS))}`
      : `${shortAt(start)} 以降`
    return { label, percentage: step.fee_percentage }
  })
}

interface Props {
  summary: ReservationSummaryRows & { reservationNumber: string | null }
  /** 例「11/19(木) 9:30」。無料期間内だけマイページから取消できる */
  freeDeadlineLabel: string | null
  feeRows: CancelFeeRow[]
  /** 一般公演（ほかの参加者の「公演成立まであと何人」が変わる） */
  isOpenEvent: boolean
  /** 使ったクーポンの割引額（円）。キャンセルするとクーポンは戻る（2026-11-22 えいきち判断） */
  couponDiscount?: number | null
  isPending: boolean
  onConfirm: (reason: string | null) => void
  onBack: () => void
}

export function ReservationCancelView({ summary, freeDeadlineLabel, feeRows, isOpenEvent, couponDiscount, isPending, onConfirm, onBack }: Props) {
  const [reason, setReason] = useState('')
  const [checked, setChecked] = useState(false)
  return (
    <div className={`min-h-screen mypage-shell ${DETAIL_PAGE_BG}`} data-testid="reservation-cancel-view">
      <PageBar title="予約の取り消し" onBack={onBack} />
      <div className="mx-auto max-w-lg space-y-3 py-3">
        <ReservationSummarySection summary={summary} />

        <DetailSection title="取り消すと" boxed>
          <DetailRows>
            <DetailRow label="今の時点" testId="reservation-cancel-fee">
              <span><span className="font-bold">無料</span>{freeDeadlineLabel ? `（${freeDeadlineLabel} まで）` : ''}</span>
            </DetailRow>
            {feeRows.map(row => (
              <DetailRow key={row.label} label={row.label}>料金の{row.percentage}%</DetailRow>
            ))}
          </DetailRows>
          <div className="mt-1 space-y-1 bg-[#f4f4f2] px-4 py-3 text-sm leading-relaxed">
            {isOpenEvent && <p>取り消すと、ほかの参加者の「公演成立まであと何人」が変わります。</p>}
            {!!couponDiscount && couponDiscount > 0 && (
              <p data-testid="reservation-cancel-coupon">使ったクーポン（{couponDiscount.toLocaleString()}円引き）はお返しします。</p>
            )}
            <p>取り消しは元に戻せません。取り消しの確認メールをお送りします。</p>
          </div>
        </DetailSection>

        <DetailSection title="予約を取り消す" boxed className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-sm font-bold">理由（任意）</span>
            <select
              className="h-[50px] w-full border border-gray-300 bg-white px-3 text-base text-foreground"
              value={reason}
              onChange={event => setReason(event.target.value)}
              disabled={isPending}
              data-testid="reservation-cancel-reason"
            >
              <option value="">選んでください</option>
              {CANCEL_REASONS.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="flex min-h-[52px] cursor-pointer items-center gap-3 border border-gray-200 px-3 text-sm">
            <input
              type="checkbox"
              className="h-6 w-6 shrink-0 accent-[#111]"
              checked={checked}
              onChange={event => setChecked(event.target.checked)}
              disabled={isPending}
              data-testid="reservation-cancel-check"
            />
            取り消しの内容を確認しました
          </label>
          <button
            type="button"
            className={DANGER_BUTTON}
            onClick={() => onConfirm(reason || null)}
            disabled={!checked || isPending}
            data-testid="reservation-cancel-confirm"
          >
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            {isPending ? '取り消しています…' : '予約を取り消す'}
          </button>
          <button type="button" className={SECONDARY_BUTTON} onClick={onBack} disabled={isPending}>やめる</button>
        </DetailSection>
      </div>
    </div>
  )
}
