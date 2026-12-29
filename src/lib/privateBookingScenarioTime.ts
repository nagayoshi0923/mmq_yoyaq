import type { SupabaseClient } from '@supabase/supabase-js'
import { isJapaneseHoliday } from '@/utils/japaneseHolidays'
import { toJstYmd } from '@/utils/jstDate'
import { getDayOfWeekJST } from '@/utils/dateUtils'

/** PerformanceModal の calculateEndTime と同様、公演本体の所要時間のみ（分） */
export type ScenarioTimingInput = {
  duration: number
  weekend_duration?: number | null
}

/**
 * HH:mm または HH:mm:ss の開始時刻に分を加算（24h 内にクランプ）
 */
export function addMinutesToHHmm(start: string, minutes: number): string {
  const normalized = start.trim().slice(0, 8)
  const parts = normalized.split(':')
  const h = parseInt(parts[0] || '0', 10) || 0
  const m = parseInt(parts[1] || '0', 10) || 0
  let total = h * 60 + m + minutes
  total = ((total % (24 * 60)) + 24 * 60) % (24 * 60)
  const eh = Math.floor(total / 60) % 24
  const em = total % 60
  return `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`
}

export function getPerformanceDurationMinutesForDate(
  dateStr: string,
  scenario: ScenarioTimingInput,
  isCustomHoliday: (d: string) => boolean
): number {
  const base = scenario.duration > 0 ? scenario.duration : 180
  const dow = getDayOfWeekJST(dateStr)
  const weekend = dow === 0 || dow === 6
  const holiday = isJapaneseHoliday(dateStr) || isCustomHoliday(dateStr)
  const wd = scenario.weekend_duration
  if ((weekend || holiday) && wd != null && wd > 0) {
    return wd
  }
  return base
}

/** 貸切候補の表示・承認用終了時刻（シナリオ公演時間に合わせる） */
export function getPrivateBookingDisplayEndTime(
  startTime: string,
  dateStr: string,
  scenario: ScenarioTimingInput,
  isCustomHoliday: (d: string) => boolean
): string {
  const mins = getPerformanceDurationMinutesForDate(dateStr, scenario, isCustomHoliday)
  return addMinutesToHHmm(startTime, mins)
}

export type ScenarioTimingFromDb = {
  title?: string | null
  preparation_minutes_by_store?: Record<string, number>
  preparation_minutes_by_event?: Record<string, number>
  /** 片付け時間（公演の後に空ける分）。この作品の店舗ごと／既存の公演ごと。無ければ 0 分 */
  cleanup_minutes_by_store?: Record<string, number>
  cleanup_minutes_by_event?: Record<string, number>
  duration: number
  weekend_duration: number | null
  /** 追加準備分。通常貸切と同様にインターバル60分に加算して空き判定する */
  extra_preparation_time: number
  /** シナリオが受け付ける貸切時間帯（未設定＝全枠許可） */
  private_booking_time_slots?: string[] | null
  /** 土日・祝日に受け付ける貸切時間帯（未設定＝全枠許可。平日の設定は流用しない。#345） */
  private_booking_time_slots_weekend?: string[] | null
  /** 作品ごとの貸切開始時刻（未設定の枠は店舗の営業時間設定） */
  private_booking_slot_start_times?: unknown
  /** 作品の公演期間（YYYY-MM-DD）。この範囲外の日は貸切の候補にできない。未設定は制限なし */
  available_from?: string | null
  available_until?: string | null
}

/** 作品の公演期間の内側か（未設定の側は制限なし） */
export function isWithinScenarioPerformancePeriod(
  date: string,
  timing: Pick<ScenarioTimingFromDb, 'available_from' | 'available_until'> | null | undefined,
): boolean {
  if (timing?.available_from && date < timing.available_from) return false
  if (timing?.available_until && date > timing.available_until) return false
  return true
}

/** 通常貸切（usePrivateBooking）と同じく公演間に最低これだけ空ける（分） */
export const PRIVATE_BOOKING_EVENT_INTERVAL_MINUTES = 60

/**
 * 既存スケジュール上の公演と、貸切の占有 [perfStart, perfOccupancyEnd] が
 * 重なりまたはインターバル不足で両立しないか。
 *
 * perfOccupancyEnd = 開始 + 公演所要 + 追加準備（店舗占有が途切れる想定時刻）
 */
export function performanceConflictsWithScheduledEvent(
  perfStartMin: number,
  perfOccupancyEndMin: number,
  eventStartMin: number,
  eventEndMin: number,
  intervalMin: number = PRIVATE_BOOKING_EVENT_INTERVAL_MINUTES
): boolean {
  if (perfStartMin >= eventEndMin) {
    return perfStartMin < eventEndMin + intervalMin
  }
  if (perfOccupancyEndMin <= eventStartMin) {
    return perfOccupancyEndMin + intervalMin > eventStartMin
  }
  return true
}

/**
 * ビュー経由でシナリオ時間情報を取得（duration は COALESCE(org, master) 済み）
 */
export async function fetchScenarioTimingFromDb(
  supabase: SupabaseClient,
  params: {
    organizationId: string | null | undefined
    /** private_groups.scenario_master_id / reservations.scenario_master_id 等 */
    scenarioLookupId: string | null | undefined
    scenarioMasterId?: string | null | undefined
  }
): Promise<ScenarioTimingFromDb> {
  const fallback = 180
  const { organizationId, scenarioLookupId, scenarioMasterId } = params
  const lookup = scenarioLookupId || scenarioMasterId
  if (!lookup) {
    return { duration: fallback, weekend_duration: null, extra_preparation_time: 0 }
  }

  let preparation: Pick<ScenarioTimingFromDb, 'preparation_minutes_by_store' | 'preparation_minutes_by_event' | 'cleanup_minutes_by_store' | 'cleanup_minutes_by_event'> = {}
  if (organizationId) {
    const today = new Date()
    const { data, error } = await supabase.rpc('get_public_preparation_context', {
      p_organization_id: organizationId, p_scenario_lookup_id: lookup,
      p_start_date: toJstYmd(today), p_end_date: toJstYmd(new Date(today.getTime() + 180 * 86400000)),
    })
    if (error) throw error
    preparation = {
      preparation_minutes_by_store: data.stores, preparation_minutes_by_event: data.events,
      cleanup_minutes_by_store: data.cleanup_stores ?? {}, cleanup_minutes_by_event: data.cleanup_events ?? {},
    }
  }

  if (organizationId) {
    const { data: viewRow, error: timingError } = await supabase.rpc('get_public_private_booking_scenario_timing', {
      p_organization_id: organizationId, p_scenario_lookup_id: lookup,
    })
    if (timingError) throw timingError

    if (viewRow && typeof viewRow.duration === 'number' && viewRow.duration > 0) {
      const prep =
        typeof viewRow.extra_preparation_time === 'number' && viewRow.extra_preparation_time > 0
          ? viewRow.extra_preparation_time
          : 0
      return {
        ...preparation,
        title: viewRow.title,
        duration: viewRow.duration,
        weekend_duration:
          typeof viewRow.weekend_duration === 'number' && viewRow.weekend_duration > 0
            ? viewRow.weekend_duration
            : null,
        extra_preparation_time: prep,
        private_booking_time_slots: viewRow.private_booking_time_slots ?? null,
        private_booking_time_slots_weekend: viewRow.private_booking_time_slots_weekend ?? null,
        private_booking_slot_start_times: viewRow.private_booking_slot_start_times ?? null,
        available_from: viewRow.available_from ?? null,
        available_until: viewRow.available_until ?? null,
      }
    }
  }

  const masterId = scenarioMasterId || lookup
  const { data: sm } = await supabase
    .from('scenario_masters')
    .select('official_duration')
    .eq('id', masterId)
    .maybeSingle()

  if (sm && typeof sm.official_duration === 'number' && sm.official_duration > 0) {
    return { ...preparation, duration: sm.official_duration, weekend_duration: null, extra_preparation_time: 0 }
  }

  return { ...preparation, duration: fallback, weekend_duration: null, extra_preparation_time: 0 }
}

/**
 * 管理画面の「朝公演 / 昼公演 / 夜公演」と、枠表示の「午前 / 午後 / 夜」を同一視する。
 * allowed が空なら全枠許可（従来どおり）。
 */
export function isPrivateBookingSlotAllowedByScenarioSettings(
  slotLabel: string,
  allowedFromScenario: string[] | undefined
): boolean {
  if (!allowedFromScenario || allowedFromScenario.length === 0) return true

  const toCanonical = (s: string): '午前' | '午後' | '夜' | null => {
    if (['午前', '朝公演', '朝'].includes(s)) return '午前'
    if (['午後', '昼公演', '昼'].includes(s)) return '午後'
    if (['夜', '夜公演'].includes(s)) return '夜'
    return null
  }

  const allowedCanon = new Set<'午前' | '午後' | '夜'>()
  for (const a of allowedFromScenario) {
    const c = toCanonical(a)
    if (c) allowedCanon.add(c)
  }

  if (allowedCanon.size === 0) {
    return allowedFromScenario.includes(slotLabel)
  }

  const labelCanon = toCanonical(slotLabel)
  if (labelCanon) return allowedCanon.has(labelCanon)
  return false
}
