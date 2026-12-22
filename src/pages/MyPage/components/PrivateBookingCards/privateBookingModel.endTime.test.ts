import { describe, expect, it } from 'vitest'
import type { Reservation } from '@/types'
import { buildPrivateBookingView } from './privateBookingModel'
import type { PrivateGroupSummary } from './privateGroupSummary'

const TODAY = '2026-10-09'
const stores = { s1: { name: '高田馬場店', address: '東京都新宿区高田馬場1-2-3' } }

function group(overrides: Partial<PrivateGroupSummary> = {}): PrivateGroupSummary {
  return {
    id: 'g1', name: null, invite_code: 'CODE1', status: 'gathering', scenario_title: '作品A', scenario_image: null,
    scenario_player_count_max: 6, member_count: 3, is_organizer: true, created_at: '2026-10-01T00:00:00Z', reservation_id: null,
    organizer_name: 'いちこ', my_member_id: 'm1', candidate_dates_count: 0, my_unanswered_count: 0, all_members_responded: false,
    schedule: null, organization_id: 'org1', survey_enabled: false, members: [], handover: null, ...overrides,
  }
}

function reservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'r1', title: '作品B', status: 'confirmed', reservation_source: 'web_private', requested_datetime: '2026-10-20T13:00:00+09:00',
    created_at: '2026-10-01T00:00:00Z', participant_count: 4, schedule_event_id: null, private_group_id: null, ...overrides,
  } as Reservation
}

describe('グループの無い旧い貸切予約の終了時刻（#1031）', () => {
  it('公演に終了時刻があればカレンダーの終了時刻に使う', () => {
    const view = buildPrivateBookingView({
      groups: [], reservations: [reservation({ schedule_event_id: 'e1', store_id: 's1' })],
      scheduleEvents: { e1: { date: '2026-10-20', start_time: '13:00:00', end_time: '17:30:00', is_private_booking: true } },
      scenarioImages: {}, surveyPending: {}, todayYmd: TODAY, stores,
    })
    const [item] = Object.values(view.bySection).flat()
    expect(item.calendar?.event).toMatchObject({ date: '2026-10-20', startTime: '13:00', endTime: '17:30' })
  })

  it('公演が分からなければ終了時刻は空（既定の長さに任せる）', () => {
    const view = buildPrivateBookingView({ groups: [], reservations: [reservation({ store_id: 's1' })], scheduleEvents: {}, scenarioImages: {}, surveyPending: {}, todayYmd: TODAY, stores })
    const [item] = Object.values(view.bySection).flat()
    expect(item.calendar?.event.endTime).toBeNull()
  })
})

describe('配役を確定するカードの説明に希望の数を出す（#1036）', () => {
  it('全員の希望がそろったらそう伝える', () => {
    const schedule = { date: '2026-11-07', start_time: '14:00', end_time: '17:00', store_name: '高田馬場店', store_id: 's1' }
    const g = group({ status: 'confirmed', schedule, casting: { method: 'self', picked: 3, total: 3, myPicked: true, surveyEnabled: false } })
    const view = buildPrivateBookingView({ groups: [g], reservations: [], scheduleEvents: {}, scenarioImages: {}, surveyPending: {}, castingConfirmed: { g1: false }, todayYmd: TODAY, stores })
    const [item] = Object.values(view.bySection).flat()
    expect(item.action).toBe('confirm_casting')
    expect(item.description).toBe('全員の希望が出ました。重なりを調整して配役を確定してください。')
  })
})
