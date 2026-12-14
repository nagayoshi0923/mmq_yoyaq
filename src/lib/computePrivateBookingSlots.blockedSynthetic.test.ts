import { describe, expect, it } from 'vitest'
import { computePrivateBookingSlots } from './computePrivateBookingSlots'
import type { BusinessHoursSettingRow } from './privateGroupCandidateSlots'
import type { PrivateBookingBlockedSlotRow } from './privateBookingBlockedSlotAvailability'

const hours = (store: string): BusinessHoursSettingRow => ({
  store_id: store,
  opening_hours: { saturday: { is_open: true, open_time: '09:00', close_time: '23:00', slot_start_times: { morning: '10:00', afternoon: '14:00', evening: '19:00' } } },
})
const compute = (storeIds: string[], rows: BusinessHoursSettingRow[], blockedSlots: PrivateBookingBlockedSlotRow[] = []) => computePrivateBookingSlots({
  date: '2030-01-05', storeIds, businessHoursByStore: new Map(rows.map(row => [row.store_id, row])),
  scenarioTiming: { duration: 180, weekend_duration: null, preparation_minutes_by_store: Object.fromEntries(storeIds.map(id => [id, 60])) },
  allStoreEvents: [], isCustomHoliday: () => false, blockedSlots,
})

describe('受付停止で希望店舗が1店に減っても、営業時間未設定の店の枠を作らない（#1085）', () => {
  it('2店希望・営業時間のある店が夜を受付停止・残る店は営業時間未設定 → 夜は出さない', () => {
    const slots = compute(['a', 'b'], [hours('a')], [{ date: '2030-01-05', store_id: 'a', time_slot: 'evening' }])
    expect(slots.some(slot => slot.key === 'evening')).toBe(false)
  })
  it('受付停止がなければ営業時間のある店の夜は出る', () => {
    expect(compute(['a', 'b'], [hours('a')]).some(slot => slot.key === 'evening')).toBe(true)
  })
  it('希望が1店で営業時間未設定なら、これまでどおり既定営業時間で補う', () => {
    expect(compute(['b'], []).length).toBeGreaterThan(0)
  })
})
