// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ReservationCancelView, cancelFeeRows } from './ReservationCancelView'
import { ParticipantCountView } from './ParticipantCountView'
import { resolveWhenSaved } from '../../hooks/useReservationDetailQuery'
import { countdownLabel } from '../ReservationDetailPage'
import { pendingNotificationCount } from '@/lib/pendingNotifications'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

let root: Root
let host: HTMLDivElement
beforeEach(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove(); document.body.innerHTML = '' })

const summary = { title: '作品A', datetimeLabel: '10/29(木) 19:00', storeName: '馬場店', participantCount: 2 }
const testId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!

it('取消画面: 予約の内容と今の時点は無料、料金の段を出し、確認のチェックを入れるまで取り消せない（見本 74:779）', () => {
  const onConfirm = vi.fn()
  act(() => root.render(
    <ReservationCancelView
      summary={{ ...summary, reservationNumber: '261011-ABCD' }}
      freeDeadlineLabel="10/27(火) 19:00"
      feeRows={[{ label: '10/27 19:00〜10/28 19:00', percentage: 50 }, { label: '10/28 19:00 以降', percentage: 100 }]}
      isOpenEvent
      couponDiscount={500}
      isPending={false}
      onConfirm={onConfirm}
      onBack={() => {}}
    />,
  ))
  const view = testId('reservation-cancel-view')
  expect(view.textContent).toContain('作品A')
  expect(view.textContent).toContain('10/29(木) 19:00')
  expect(testId('reservation-cancel-fee').textContent).toContain('無料（10/27(火) 19:00 まで）')
  expect(view.textContent).toContain('料金の50%')
  expect(view.textContent).toContain('10/28 19:00 以降')
  expect(view.textContent).toContain('公演成立まであと何人')
  expect(testId('reservation-cancel-coupon').textContent).toContain('500円引き')
  const confirm = testId('reservation-cancel-confirm') as HTMLButtonElement
  expect(confirm.disabled).toBe(true)
  act(() => (testId('reservation-cancel-check') as HTMLInputElement).click())
  expect(confirm.disabled).toBe(false)
  act(() => confirm.click())
  expect(onConfirm).toHaveBeenCalledWith(null)
})

it('料金の段: 料金がかかり始める時刻ごとに1行、最後は「以降」。開演後・無断の段は出さない', () => {
  const start = new Date('2026-10-29T19:00:00+09:00')
  const rows = cancelFeeRows(start, [
    { hours_before: 24, fee_percentage: 100 },
    { hours_before: 48, fee_percentage: 50 },
    { hours_before: -1, fee_percentage: 100 },
  ])
  expect(rows.map(r => r.percentage)).toEqual([50, 100])
  expect(rows[0].label).toMatch(/^10\/27 19:00〜10\/28 19:00$/)
  expect(rows[1].label).toBe('10/28 19:00 以降')
  expect(cancelFeeRows(null, [{ hours_before: 24, fee_percentage: 100 }])).toEqual([])
})

it('人数を変える: − ＋ で人数を選び、変更前・変更後の合計と #1026 の「最大 N 人まで変更できます」を出す（見本 74:737）', () => {
  const onValueChange = vi.fn()
  act(() => root.render(
    <ParticipantCountView
      summary={summary} value={3} onValueChange={onValueChange}
      maxSelectableCount={8} canDecrease decreaseDeadlineLabel="10/28(水) 19:00" unitPrice={5000}
      canSubmit isPending={false} onConfirm={() => {}} onBack={() => {}}
    />,
  ))
  const view = testId('participant-count-view')
  expect(view.textContent).toContain('最大8人まで変更できます')
  expect(view.textContent).toContain('10/28(水) 19:00 まで（公演の24時間前まで）')
  expect(view.textContent).toContain('2人・合計 10,000円')
  expect(testId('participant-count-total').textContent).toContain('3人・合計 15,000円')
  act(() => document.querySelector<HTMLButtonElement>('[aria-label="1人増やす"]')!.click())
  expect(onValueChange).toHaveBeenCalledWith(4)
})

it('人数を減らせる期限を過ぎたら追加のみの案内で、今の人数より減らせない', () => {
  act(() => root.render(
    <ParticipantCountView
      summary={summary} value={2} onValueChange={() => {}}
      maxSelectableCount={8} canDecrease={false} decreaseDeadlineLabel="10/28(水) 19:00" unitPrice={5000}
      canSubmit isPending={false} onConfirm={() => {}} onBack={() => {}}
    />,
  ))
  expect(document.body.textContent).toContain('人数を減らせる期限（10/28(水) 19:00）を過ぎたため、人数の追加のみできます')
  expect(document.querySelector<HTMLButtonElement>('[aria-label="1人減らす"]')!.disabled).toBe(true)
  expect((testId('participant-count-confirm') as HTMLButtonElement).disabled).toBe(true)
})

it('割引のある予約は変更前をサーバー確定金額（割引後）で出し、割引は付け直すと添える（公開前検証 P2・#1084 の続き）', () => {
  act(() => root.render(
    <ParticipantCountView
      summary={summary} value={3} onValueChange={() => {}}
      maxSelectableCount={8} canDecrease decreaseDeadlineLabel="10/28(水) 19:00" unitPrice={4500}
      currentTotal={8000} currentDiscount={1000}
      canSubmit isPending={false} onConfirm={() => {}} onBack={() => {}}
    />,
  ))
  expect(document.body.textContent).toContain('2人・合計 8,000円')
  expect(testId('participant-count-total').textContent).toContain('3人・合計 13,500円（割引前）')
  const note = testId('participant-count-discount-note').textContent
  expect(note).toContain('−1,000円')
  expect(note).toContain('変更後の人数で同じ条件のまま計算し直して差し引きます')
})

it('公演までの日数の表示', () => {
  expect(countdownLabel('2026-11-21', '2026-11-15')).toBe('公演まであと6日')
  expect(countdownLabel('2026-11-15', '2026-11-15')).toBe('本日公演')
  expect(countdownLabel('2026-11-14', '2026-11-15')).toBe('公演は終わりました')
})

it('保存できた時点で解決し、通知は裏で続ける（その間はタブを閉じる前に確認）（点検 36）', async () => {
  let finishNotifications!: () => void
  const result = await resolveWhenSaved<string>((onSaved) => new Promise<string>((resolve) => {
    onSaved('saved')
    finishNotifications = () => resolve('done')
  }))
  expect(result).toBe('saved')
  expect(pendingNotificationCount()).toBe(1)
  finishNotifications()
  await Promise.resolve(); await Promise.resolve()
  expect(pendingNotificationCount()).toBe(0)
})

it('保存前の失敗はそのまま失敗', async () => {
  await expect(resolveWhenSaved(() => Promise.reject(new Error('save failed')))).rejects.toThrow('save failed')
})
