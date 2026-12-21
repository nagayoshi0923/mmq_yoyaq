/**
 * 集合（開演 10 分前）の日付と時刻。0:00〜0:09 開演のときは集合が前日の夜になるので、
 * 日付も前日にして返す（「開催 10/11 00:05」「集合 23:55」が同じ日の夜に見えないように。#1029 P2）。
 * 日付は JST の YYYY-MM-DD の文字列のまま計算する（端末の時間帯に左右されない）。
 */
import { meetingTimeOf } from '@/lib/calendarEvent'

export interface MeetingDateTime {
  /** 集合の日付（JST の YYYY-MM-DD） */
  date: string
  /** 集合の時刻（HH:MM） */
  time: string
  /** 開催日の前日に集合するとき true（画面で日付も添える） */
  previousDay: boolean
}

function previousYmd(ymd: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd)
  if (!m) return null
  const prev = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${prev.getUTCFullYear()}-${pad(prev.getUTCMonth() + 1)}-${pad(prev.getUTCDate())}`
}

export function meetingDateTimeOf(date: string | null | undefined, startTime: string | null | undefined): MeetingDateTime | null {
  const time = meetingTimeOf(startTime)
  if (!time || !date) return null
  const start = /^(\d{1,2}):(\d{2})/.exec(startTime ?? '')
  const startMinutes = start ? Number(start[1]) * 60 + Number(start[2]) : null
  if (startMinutes !== null && startMinutes < 10) {
    const prev = previousYmd(date)
    if (prev) return { date: prev, time, previousDay: true }
  }
  return { date, time, previousDay: false }
}
