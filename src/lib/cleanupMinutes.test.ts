import { describe, expect, it } from 'vitest'
import { checkTimeOverlapWithPreparation, computePlacedStartTimeWithPreparation, requiredGapMinutes } from '@/utils/eventOperationUtils'
import { withPreparationAndCleanup, type ScheduleEventLike } from '@/lib/privateBookingSlotAvailability'
import { hasStoreTimeConflict } from '@/pages/PrivateBookingManagement/utils/privateBookingConflicts'
import { resolveCleanupMinutes, type PreparationSettings } from '../../supabase/functions/_shared/preparation-settings'

// 片付け時間（2026-12-29）: 公演 A → B の間は「A の片付け時間 + B の準備時間」空ける。既定 0 分は今までと同じ。
describe('片付け時間', () => {
  it('設定が無ければ今までと同じ（準備時間 60 分だけ）', () => {
    expect(checkTimeOverlapWithPreparation('10:00', '13:00', '14:00', '17:00', 60, 60, '2027-01-10', '2027-01-10').overlap).toBe(false)
  })
  it('前の公演の片付け時間を足す（13:00 終わり・片付け 30 分・準備 60 分 → 14:30 から）', () => {
    const r = checkTimeOverlapWithPreparation('10:00', '13:00', '14:00', '17:00', 60, 60, '2027-01-10', '2027-01-10', 30, 0)
    expect(r).toEqual({ overlap: true, reason: '間隔不足（前の公演の後に90分必要）' })
    expect(checkTimeOverlapWithPreparation('10:00', '13:00', '14:30', '17:30', 60, 60, '2027-01-10', '2027-01-10', 30, 0).overlap).toBe(false)
  })
  it('新しく置く公演が前のときは、その公演の片付け時間を足す', () => {
    const r = checkTimeOverlapWithPreparation('14:00', '17:00', '10:00', '13:00', 60, 60, '2027-01-10', '2027-01-10', 0, 30)
    expect(r).toEqual({ overlap: true, reason: '間隔不足（次の公演の前に90分必要）' })
  })
  it('日付なしの判定（公演の編集画面）でも同じ', () => {
    expect(checkTimeOverlapWithPreparation('10:00', '13:00', '14:00', '17:00', 60, 60, undefined, undefined, 30, 0).overlap).toBe(true)
    expect(checkTimeOverlapWithPreparation('10:00', '13:00', '14:00', '17:00', 60, 60).overlap).toBe(false)
  })
  it('移動・複製の開始時刻は直前公演の片付け時間ぶん繰り下げる', () => {
    expect(computePlacedStartTimeWithPreparation('13:00', [{ start_time: '09:00', end_time: '12:00', cleanup_minutes: 30 }], 60)).toBe('13:30')
    expect(computePlacedStartTimeWithPreparation('13:00', [{ start_time: '09:00', end_time: '12:00' }], 60)).toBe('13:00')
  })
  it('作品・公演の指定を継承して読み、古い応答（cleanup 無し）は 0 分', () => {
    const data: PreparationSettings = { organization: null, stores: {}, scenarios: {}, performances: {}, cleanup: { organization: null, stores: {}, scenarios: { s1: 30 }, performances: { e1: 45 } } }
    expect(resolveCleanupMinutes(data, { scenarioId: 's1' })).toBe(30)
    expect(resolveCleanupMinutes(data, { scenarioId: 's1', eventId: 'e1' })).toBe(45)
    expect(resolveCleanupMinutes(data, { scenarioId: 'other' })).toBe(0)
    expect(resolveCleanupMinutes({ organization: null, stores: {}, scenarios: {}, performances: {} }, { scenarioId: 's1' })).toBe(0)
  })
  it('貸切の空き枠: 既存の公演は片付け時間ぶん終わりを延ばし、前に置くときはこの作品の片付け時間を準備時間に足す', () => {
    const [e] = withPreparationAndCleanup<ScheduleEventLike>([{ id: 'e1', store_id: 'st', date: '2027-01-10', start_time: '10:00', end_time: '13:00' }], {
      preparation_minutes_by_event: { e1: 60 }, cleanup_minutes_by_event: { e1: 30 }, cleanup_minutes_by_store: { st: 20 },
    })
    expect(e.end_time).toBe('13:30')
    expect(e.preparation_minutes).toBe(80)
    const [same] = withPreparationAndCleanup([{ id: 'e1', store_id: 'st', start_time: '10:00', end_time: '13:00', preparation_minutes: 60 }], {})
    expect(same).toMatchObject({ end_time: '13:00', preparation_minutes: 60 })
  })
  it('貸切の承認画面の店舗の重なり判定にも足す', () => {
    const settings: PreparationSettings = { organization: null, stores: {}, scenarios: {}, performances: {}, cleanup: { organization: null, stores: {}, scenarios: {}, performances: { ev: 30 } } }
    const event = { id: 'ev', store_id: 'st', date: '2027-01-10', start_time: '10:00', end_time: '13:00', reservation_id: null } as never
    const candidate = { date: '2027-01-10', startTime: '14:00', endTime: '17:00' } as never
    expect(hasStoreTimeConflict(candidate, event, 'req', 'st', 'm', settings)).toBe(true)
    expect(hasStoreTimeConflict(candidate, event, 'req', 'st', 'm', { ...settings, cleanup: undefined })).toBe(false)
  })
})

describe('requiredGapMinutes（間隔不足の文言に出す分数）', () => {
  it('理由に書かれた必要分数を取り出す（片付け30＋準備60）', () => {
    expect(requiredGapMinutes('間隔不足（前の公演の後に90分必要）')).toBe(90)
    expect(requiredGapMinutes('13:00〜17:00（間隔不足（次の公演の前に75分必要））')).toBe(75)
  })
  it('読み取れないときは標準の60分', () => {
    expect(requiredGapMinutes(undefined)).toBe(60)
    expect(requiredGapMinutes('時間が重複')).toBe(60)
  })
})
