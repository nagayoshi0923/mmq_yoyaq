/**
 * 貸切タイムスロット生成の共通ロジック。
 *
 * シナリオ詳細ページ（usePrivateBooking）とグループ候補日追加（AddCandidateDates）、
 * 予約リクエストページで同一の結果を返すために統合した純粋関数。
 *
 * 内部では既存のヘルパーを活用:
 * - getPrivateBookingStoreSlotFeasibility (営業時間 + 既存公演から枠ごとの最早開始を算出)
 * - isProposedPrivateBookingStartFeasible (提案開始が営業枠に収まるか検証)
 * - getPerformanceDurationMinutesForDate  (平日/土日祝で所要時間を決定)
 */

import { buildPrivateBookingBlockedSlotIndex, getPrivateBookingCandidateBlockedState, type PrivateBookingBlockedSlotRow } from '@/lib/privateBookingBlockedSlotAvailability'
import { isJapaneseHoliday } from '@/utils/japaneseHolidays'
import { getDayOfWeekJST } from '@/utils/dateUtils'
import {
  getPerformanceDurationMinutesForDate,
  PRIVATE_BOOKING_EVENT_INTERVAL_MINUTES,
  isPrivateBookingSlotAllowedByScenarioSettings,
} from '@/lib/privateBookingScenarioTime'
import { getPerStoreSlotsForDate, type BusinessHoursSettingRow } from '@/lib/privateGroupCandidateSlots'
import {
  getPrivateBookingStoreSlotFeasibility,
  isProposedPrivateBookingStartFeasible,
  PRIVATE_BOOKING_DAY_END_MINUTES,
  type PrivateBookingStoreSlotFeasibility,
} from '@/lib/privateBookingStoreSlotFeasibility'
import { getWeekendEveningStartFloorMinutes } from '@/lib/scenarioWeekendEveningPrivateBooking'
import { timeStrToMinutes, withPreparationAndCleanup, type ScheduleEventLike } from '@/lib/privateBookingSlotAvailability'

import {
  applyScenarioSlotStartTimesToRow,
  type ScenarioSlotStartTimes,
} from '@/lib/privateBookingSlotStartTimes'

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface ComputePrivateBookingSlotsParams {
  date: string
  storeIds: string[]
  businessHoursByStore: Map<string, BusinessHoursSettingRow>
  scenarioTiming: {
    duration: number
    weekend_duration: number | null
    extra_preparation_time?: number
    preparation_minutes_by_store?: Record<string, number>
    preparation_minutes_by_event?: Record<string, number>
    cleanup_minutes_by_store?: Record<string, number>
    cleanup_minutes_by_event?: Record<string, number>
  }
  allStoreEvents: ScheduleEventLike[]
  blockedSlots?: PrivateBookingBlockedSlotRow[]
  isCustomHoliday: (date: string) => boolean
  privateBookingTimeSlots?: string[]
  /** 土日・祝日（独自休日を含む）に受け付ける時間帯。未設定・空なら全枠。平日の設定は流用しない（#345） */
  privateBookingTimeSlotsWeekend?: string[] | null
  scenarioTitle?: string
  /** 作品ごとの貸切開始時刻（平日 / 土日祝 × 朝・昼・夜）。未設定の枠は店舗の営業時間設定 */
  scenarioSlotStartTimes?: ScenarioSlotStartTimes | null
}

export interface PrivateBookingSlot {
  key: 'morning' | 'afternoon' | 'evening'
  label: '午前' | '午後' | '夜'
  startTime: string
  endTime: string
  /** 前後の公演から逆算して標準の開始時刻からずらした枠（DB の adjusted） */
  adjusted?: boolean
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

type SlotKey = 'morning' | 'afternoon' | 'evening'

const HARD_DAY_LIMIT = PRIVATE_BOOKING_DAY_END_MINUTES // 23:00

function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

type SlotCandidate = {
  weekdayMorningOnly: boolean
  eveningDeadline: number
  preparationMinutes: number
  earliestStart: number
  slotEnd: number
  slotBaselineStart: number
  priorEventEarliestStartMin: number
}

function applyEveningStartFloorToFeasibility(
  f: PrivateBookingStoreSlotFeasibility,
  floorMin: number
): PrivateBookingStoreSlotFeasibility {
  if (floorMin <= f.slotBandStart) return f
  return {
    ...f,
    slotBandStart: floorMin,
    minAllowedStart: Math.max(f.minAllowedStart, floorMin),
  }
}

/**
 * 指定スロットについて、全候補店舗の中で最も早く開始できるパターンを返す。
 * どの店舗でも枠が成立しなければ null。
 */
function getBestSlotCandidateAcrossStores(
  targetDate: string,
  storeIds: string[],
  slotKey: SlotKey,
  businessHoursByStore: Map<string, BusinessHoursSettingRow>,
  allStoreEvents: ScheduleEventLike[],
  isCustomHoliday: (d: string) => boolean,
  isWeekendOrHoliday: boolean,
  durationMinutes: number,
  legacyExtraPrepTime: number,
  eveningStartFloorMinutes: number | null,
  preparationByStore?: Record<string, number>,
  /** お客様が希望した店舗の数（受付停止で絞る前）。営業時間未設定を既定営業時間で補うのは希望が1店のときだけ（#1085） */
  requestedStoreCount: number = storeIds.length,
): SlotCandidate | null {
  const allowSynthetic = requestedStoreCount === 1 && storeIds.length === 1
  const candidates: SlotCandidate[] = []

  for (const storeId of storeIds) {
    const preparation = preparationByStore?.[storeId]
    const extraPrepTime = preparation === undefined ? legacyExtraPrepTime : 0
    const row = businessHoursByStore.get(storeId)
    const bands = getPerStoreSlotsForDate(targetDate, row, isCustomHoliday, { allowSyntheticWhenMissingRow: allowSynthetic, respectConfiguredHours: true })
    const eveningDeadline = (bands?.find(band => band.key === 'evening')?.startMin ?? 1140)
      - (preparation ?? PRIVATE_BOOKING_EVENT_INTERVAL_MINUTES)
    const afternoonStart = bands?.find(band => band.key === 'afternoon')?.startMin ?? 780
    const weekdayMorningOnly = eveningDeadline - durationMinutes - extraPrepTime < afternoonStart
    if (!isWeekendOrHoliday && ((slotKey === 'morning' && !weekdayMorningOnly)
      || (slotKey === 'afternoon' && weekdayMorningOnly))) continue
    let f = getPrivateBookingStoreSlotFeasibility(
      targetDate, storeId, slotKey, row, allStoreEvents, isCustomHoliday, allowSynthetic, preparation, true,
    )
    if (!f) continue
    if (slotKey === 'evening' && eveningStartFloorMinutes != null) {
      f = applyEveningStartFloorToFeasibility(f, eveningStartFloorMinutes)
    }

    let startForFeasibility: number

    if (
      slotKey === 'evening' &&
      f.slotBandStart + durationMinutes > HARD_DAY_LIMIT
    ) {
      const reverseStart = HARD_DAY_LIMIT - durationMinutes
      let latestPriorEnd = 0
      for (const ev of allStoreEvents) {
        const ed = ev.date ? String(ev.date).split('T')[0] : ''
        if (ed !== targetDate) continue
        const sid = ev.store_id ?? ev.stores?.id ?? null
        if (sid !== storeId) continue
        if (!ev.start_time) continue
        const eStart = timeStrToMinutes(String(ev.start_time))
        if (eStart === null || eStart > reverseStart) continue
        const eEnd = ev.end_time
          ? (timeStrToMinutes(String(ev.end_time)) ?? eStart + 240)
          : eStart + 240
        const endBuf = eEnd + (preparation ?? PRIVATE_BOOKING_EVENT_INTERVAL_MINUTES)
        if (endBuf > latestPriorEnd) latestPriorEnd = endBuf
      }
      startForFeasibility = Math.max(reverseStart, latestPriorEnd)
    } else if (slotKey === 'afternoon') {
      // 午後: configured start (14:00) で開始すると次予約に干渉する場合のみ
      // 「次予約 - 60min - duration」から逆算して前倒し開始する
      const configuredStart = f.minAllowedStart
      const configuredEnd = configuredStart + durationMinutes + extraPrepTime
      let endLimitFromNextEvent = f.slotBandEnd
      for (const ev of allStoreEvents) {
        const ed = ev.date ? String(ev.date).split('T')[0] : ''
        if (ed !== targetDate) continue
        const sid = ev.store_id ?? ev.stores?.id ?? null
        if (sid !== storeId) continue
        if (!ev.start_time) continue
        const eStart = timeStrToMinutes(String(ev.start_time))
        if (eStart === null) continue
        if (eStart < f.slotBandStart) continue
        const candidate = eStart - (ev.preparation_minutes ?? PRIVATE_BOOKING_EVENT_INTERVAL_MINUTES)
        if (candidate < endLimitFromNextEvent) endLimitFromNextEvent = candidate
      }
      if (configuredEnd > endLimitFromNextEvent) {
        const reverseStart = endLimitFromNextEvent - durationMinutes - extraPrepTime
        let latestPriorEnd = 0
        for (const ev of allStoreEvents) {
          const ed = ev.date ? String(ev.date).split('T')[0] : ''
          if (ed !== targetDate) continue
          const sid = ev.store_id ?? ev.stores?.id ?? null
          if (sid !== storeId) continue
          if (!ev.start_time) continue
          const eStart = timeStrToMinutes(String(ev.start_time))
          if (eStart === null || eStart > reverseStart) continue
          const eEnd = ev.end_time
            ? (timeStrToMinutes(String(ev.end_time)) ?? eStart + 240)
            : eStart + 240
          const endBuf = eEnd + (preparation ?? PRIVATE_BOOKING_EVENT_INTERVAL_MINUTES)
          if (endBuf > latestPriorEnd) latestPriorEnd = endBuf
        }
        startForFeasibility = Math.max(reverseStart, latestPriorEnd)
        // 逆算結果が「午後帯の開始 (slotBandStart, 通常 14:00)」より早い = 実質午前帯のため
        // この店舗は午後候補として push しない (午前スロットと重複表示する原因になる)
        if (startForFeasibility < f.slotBandStart) {
          continue
        }
        // 逆算した開始でも次予約までに本編 + 準備時間が収まらなければ枠不成立。
        // 例: 朝公演 09:00-13:00 (+60分バッファで 14:00 まで) があり、午後公演が 14:00 開始の場合、
        // 逆算開始は 14:00 になるが 14:00 から 150分 走ると次予約と直接 collide する。
        if (
          startForFeasibility + durationMinutes + extraPrepTime > endLimitFromNextEvent
        ) {
          continue
        }
      } else {
        startForFeasibility = configuredStart
      }
    } else {
      startForFeasibility = f.minAllowedStart
    }

    if (!bands?.some(band => band.key === slotKey) || startForFeasibility < Math.min(...bands.map(band => band.startMin))) continue

    // 各店舗の締切まで検証してから、全店舗中の最早候補を選ぶ。
    if (!isWeekendOrHoliday && slotKey === 'afternoon'
      && startForFeasibility + durationMinutes + extraPrepTime > eveningDeadline) continue

    const effectiveMin =
      slotKey === 'evening' && startForFeasibility < f.slotBandStart
        ? startForFeasibility
        : startForFeasibility

    const multiOccupancyOverride =
      startForFeasibility + durationMinutes + extraPrepTime > f.slotBandEnd
        ? HARD_DAY_LIMIT + (slotKey === 'evening' ? extraPrepTime : 0)
        : undefined

    if (
      !isProposedPrivateBookingStartFeasible(
        f,
        startForFeasibility,
        durationMinutes,
        extraPrepTime,
        { targetDateYmd: targetDate, storeId, dayEvents: allStoreEvents },
        effectiveMin,
        multiOccupancyOverride,
      )
    ) {
      continue
    }

    candidates.push({
      weekdayMorningOnly,
      eveningDeadline,
      preparationMinutes: preparation ?? PRIVATE_BOOKING_EVENT_INTERVAL_MINUTES,
      earliestStart: startForFeasibility,
      slotEnd: f.slotBandEnd,
      slotBaselineStart: f.slotBandStart,
      priorEventEarliestStartMin: f.priorEventEarliestStartMin,
    })
  }

  if (candidates.length === 0) return null
  return candidates.reduce((a, b) => (a.earliestStart < b.earliestStart ? a : b))
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

export function computePrivateBookingSlots(
  params: ComputePrivateBookingSlotsParams,
): PrivateBookingSlot[] {
  const {
    date,
    storeIds,
    businessHoursByStore,
    scenarioTiming,
    allStoreEvents: rawEvents,
    blockedSlots = [],
    isCustomHoliday,
    privateBookingTimeSlots,
    privateBookingTimeSlotsWeekend,
    scenarioTitle,
    scenarioSlotStartTimes,
  } = params

  if (storeIds.length === 0) return []
  const allStoreEvents = withPreparationAndCleanup(rawEvents, scenarioTiming)

  const targetDate = date.split('T')[0]
  const dayOfWeek = getDayOfWeekJST(targetDate)
  const isWeekendOrHoliday =
    dayOfWeek === 0 ||
    dayOfWeek === 6 ||
    isJapaneseHoliday(targetDate) ||
    isCustomHoliday(targetDate)
  // 作品の開始時刻を店舗設定の開始時刻に上書きする（開始時刻以外の判定は店舗設定と同じ計算）。
  // 店舗の特別営業日は土日祝の設定で動くため、作品の開始時刻も土日祝の値を使う。
  const businessHoursForScenario = scenarioSlotStartTimes
    ? new Map([...businessHoursByStore].map(([storeId, row]) => [
        storeId,
        applyScenarioSlotStartTimesToRow(
          row,
          scenarioSlotStartTimes,
          isWeekendOrHoliday || Boolean(row?.special_open_days?.some(day => day.date === targetDate)),
        ) ?? row,
      ]))
    : businessHoursByStore
  const eveningStartFloorMinutes = getWeekendEveningStartFloorMinutes(
    isWeekendOrHoliday,
    scenarioTitle,
  )

  const durationMinutes = getPerformanceDurationMinutesForDate(
    targetDate,
    scenarioTiming,
    isCustomHoliday,
  )
  const extraPrepTime = scenarioTiming.preparation_minutes_by_store ? 0 : scenarioTiming.extra_preparation_time || 0

  const blockedIndex = buildPrivateBookingBlockedSlotIndex(blockedSlots)
  const getFeasibility = (slotKey: SlotKey) =>
    getBestSlotCandidateAcrossStores(
      targetDate,
      getPrivateBookingCandidateBlockedState({ date: targetDate, timeSlot: slotKey }, storeIds, blockedIndex).availableStoreIds,
      slotKey,
      businessHoursForScenario,
      allStoreEvents,
      isCustomHoliday,
      isWeekendOrHoliday,
      durationMinutes,
      extraPrepTime,
      slotKey === 'evening' ? eveningStartFloorMinutes : null,
      scenarioTiming.preparation_minutes_by_store,
      storeIds.length,
    )

  const morningCandidate = getFeasibility('morning')
  const afternoonCandidate = getFeasibility('afternoon')
  const eveningCandidate = getFeasibility('evening')

  const slotDefs: {
    key: SlotKey
    label: '午前' | '午後' | '夜'
    candidate: SlotCandidate | null
  }[] = [
    { key: 'morning', label: '午前', candidate: morningCandidate },
    { key: 'afternoon', label: '午後', candidate: afternoonCandidate },
    { key: 'evening', label: '夜', candidate: eveningCandidate },
  ]

  const results: PrivateBookingSlot[] = []

  for (const def of slotDefs) {
    if (!def.candidate) continue

    let startMinutes: number
    let effectiveSlotEndLimit = def.candidate.slotEnd

    if (def.key === 'evening') {
      const configuredStart = def.candidate.slotBaselineStart
      const reverseCalculatedStart = HARD_DAY_LIMIT - durationMinutes
      const hasEarlierEvent = def.candidate.earliestStart > configuredStart

      if (hasEarlierEvent) {
        startMinutes = def.candidate.earliestStart
      } else if (configuredStart + durationMinutes <= HARD_DAY_LIMIT) {
        startMinutes = configuredStart
      } else {
        startMinutes = reverseCalculatedStart
      }

      if (startMinutes + durationMinutes > HARD_DAY_LIMIT) continue
    } else if (
      !isWeekendOrHoliday &&
      (def.key === 'morning' || def.key === 'afternoon')
    ) {
      const { eveningDeadline, weekdayMorningOnly } = def.candidate
      const priorFloor = def.candidate.priorEventEarliestStartMin

      if (weekdayMorningOnly) {
        startMinutes = Math.max(def.candidate.slotBaselineStart, priorFloor)
        if (startMinutes + durationMinutes + extraPrepTime > HARD_DAY_LIMIT) {
          continue
        }
        effectiveSlotEndLimit = HARD_DAY_LIMIT
      } else {
        startMinutes = Math.max(def.candidate.slotBaselineStart, priorFloor)
        if (startMinutes + durationMinutes + extraPrepTime > eveningDeadline) {
          continue
        }
      }
    } else {
      startMinutes = def.candidate.earliestStart
    }

    const endMinutes = startMinutes + durationMinutes
    if (startMinutes >= effectiveSlotEndLimit) continue
    if (endMinutes > HARD_DAY_LIMIT) continue

    // Boundary extension: end exceeds slot limit but may still fit in the day
    //
    // 複数店舗選択時は「いずれか 1 店舗でも収まればOK」(OR判定) にする必要がある。
    // 各店舗ごとに「自店で startMinutes 以降の最早イベント」を集めて、
    // - イベント無しの店舗が 1 つでもあれば → 制約なし (HARD_DAY_LIMIT - extraPrep)
    // - 全店イベントあり → 各店の最早 next event のうち「最も後ろ」の店舗で判定
    //   (どこかでは収まる、を取る)
    if (endMinutes > effectiveSlotEndLimit) {
      let anyStoreWithoutNext = false
      let bestNextEventStart: number | null = null
      for (const storeId of storeIds) {
        let storeNextEventStart: number | null = null
        for (const ev of allStoreEvents) {
          const evDate = ev.date ? String(ev.date).split('T')[0] : ''
          if (evDate !== targetDate) continue
          const sid = ev.store_id ?? ev.stores?.id ?? null
          if (sid !== storeId) continue
          if (!ev.start_time) continue
          const evStart = timeStrToMinutes(String(ev.start_time))
          if (evStart !== null && evStart > startMinutes) {
            const deadline = evStart - (ev.preparation_minutes ?? PRIVATE_BOOKING_EVENT_INTERVAL_MINUTES)
            if (storeNextEventStart === null || deadline < storeNextEventStart) {
              storeNextEventStart = deadline
            }
          }
        }
        if (storeNextEventStart === null) {
          anyStoreWithoutNext = true
          break
        }
        if (bestNextEventStart === null || storeNextEventStart > bestNextEventStart) {
          bestNextEventStart = storeNextEventStart
        }
      }

      const bufferNeeded = extraPrepTime
      const effectiveEndLimit = anyStoreWithoutNext
        ? HARD_DAY_LIMIT - extraPrepTime
        : (bestNextEventStart ?? HARD_DAY_LIMIT) - bufferNeeded

      if (endMinutes > effectiveEndLimit) continue
    }

    results.push({
      key: def.key,
      label: def.label,
      startTime: minutesToTime(startMinutes),
      endTime: minutesToTime(endMinutes),
    })
  }

  // 同じ時刻のスロットが複数あったら優先度の高い方 (夜 > 午後 > 午前) を残す。
  // 夜が逆算で 18:30 になり、午後候補も同じ前提で 18:30 に押し出された結果、
  // 「午後」と「夜」が同じ時刻で重複表示されるケースを潰す。
  const slotPriority: Record<SlotKey, number> = { morning: 1, afternoon: 2, evening: 3 }
  const dedupedByTime = new Map<string, PrivateBookingSlot>()
  for (const slot of results) {
    const key = `${slot.startTime}-${slot.endTime}`
    const existing = dedupedByTime.get(key)
    if (!existing || slotPriority[slot.key] > slotPriority[existing.key]) {
      dedupedByTime.set(key, slot)
    }
  }

  return Array.from(dedupedByTime.values()).filter((slot) =>
    isPrivateBookingSlotAllowedByScenarioSettings(
      slot.label,
      isWeekendOrHoliday ? (privateBookingTimeSlotsWeekend ?? undefined) : privateBookingTimeSlots,
    ),
  )
}
