/**
 * 「カレンダーに登録」「地図を開く」を公演の終了後に出し続けないための判定（#1031 P2）。
 * 終了の瞬間は calendarEventTimes と同じ求め方（終了時刻 → 所要時間 → 3 時間）にそろえる。
 */
import { calendarEventTimes, type CalendarEventInput } from './calendarEvent'

/** 「20261101T050000Z」→ UTC のミリ秒 */
function utcStampToMs(stamp: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(stamp)
  if (!m) return null
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]))
}

/** 公演の終了時刻を過ぎていれば true。日付や開演時刻が読めないときは false（隠さない） */
export function calendarEventHasEnded(input: CalendarEventInput, now: Date = new Date()): boolean {
  const times = calendarEventTimes(input)
  if (!times) return false
  const endMs = utcStampToMs(times.end)
  if (endMs === null) return false
  return now.getTime() >= endMs
}
