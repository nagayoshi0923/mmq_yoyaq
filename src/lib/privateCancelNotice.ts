/**
 * 貸切の取消についての案内（点検 35。社長決定 2026-10-11: 期限は変えず、説明を足す）。
 * マイページから取り消せる期限と、キャンセル料がかかり始める時期を 1 文で伝える。
 * #1067: 既定値ではなく、申し込む店舗の公開規定の数字を使う。店舗が決まっていない・規定を読めないときは数字を出さない。
 * 申込シート・作品ページからの貸切申込の確認・申込完了の画面・確定後の概要で同じ文を出す。
 */
import { DEFAULT_PRIVATE_CANCEL_DEADLINE_HOURS } from '@/constants/cancellationPolicyDefaults'
import { hoursBeforeLabel } from '@/lib/cancellationSummary'
import type { PublicCancellationPolicy } from '@/lib/publicCancellationPolicy'

export interface PrivateCancelTerms {
  /** マイページから取り消せるのは公演の何時間前まで */
  deadlineHours: number
  /** キャンセル料がかかり始めるのは公演の何時間前から（無ければ null） */
  firstPaidHours: number | null
}

/** 公開規定から貸切の取消の数字を取り出す（期限 0 は旧運用なので既定値に読み替える） */
export function privateCancelTermsOf(policy: Pick<PublicCancellationPolicy, 'private_cancellation_deadline_hours' | 'private_cancellation_fees'>): PrivateCancelTerms {
  const raw = policy.private_cancellation_deadline_hours
  const deadlineHours = raw && raw > 0 ? raw : DEFAULT_PRIVATE_CANCEL_DEADLINE_HOURS
  const paid = (policy.private_cancellation_fees ?? [])
    .filter(fee => fee.hours_before >= 0 && fee.fee_percentage > 0)
    .sort((a, b) => b.hours_before - a.hours_before)[0]
  return { deadlineHours, firstPaidHours: paid ? paid.hours_before : null }
}

/** 複数店舗の規定が同じ数字ならその数字、違えば null */
export function commonPrivateCancelTerms(policies: ReadonlyArray<Pick<PublicCancellationPolicy, 'private_cancellation_deadline_hours' | 'private_cancellation_fees'>>): PrivateCancelTerms | null {
  if (policies.length === 0) return null
  const all = policies.map(privateCancelTermsOf)
  const first = all[0]
  return all.every(t => t.deadlineHours === first.deadlineHours && t.firstPaidHours === first.firstPaidHours) ? first : null
}

/**
 * 例: 「マイページから取り消せるのは公演の30日前までです。それより後の取消は店舗へご連絡ください（7日前からはキャンセル料がかかります）。」
 * terms が無いとき（店舗が決まっていない・店舗ごとに違う・読み込み中）は、数字を出さずにキャンセルポリシーへ案内する。
 */
export function privateCancelNoticeText(terms?: PrivateCancelTerms | null): string {
  if (!terms) {
    return 'マイページから取り消せる期限とキャンセル料は店舗ごとに決まっています。期限を過ぎてからの取消は店舗へご連絡ください。くわしくはキャンセルポリシーをご確認ください。'
  }
  const paid = terms.firstPaidHours != null ? hoursBeforeLabel(terms.firstPaidHours) : null
  return `マイページから取り消せるのは公演の${hoursBeforeLabel(terms.deadlineHours)}までです。それより後の取消は店舗へご連絡ください${paid ? `（${paid}からはキャンセル料がかかります）` : '（キャンセル料がかかる場合があります）'}。`
}
