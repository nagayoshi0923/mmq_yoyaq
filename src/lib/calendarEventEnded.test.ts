import { describe, expect, it } from 'vitest'
import { calendarEventHasEnded } from './calendarEventEnded'

const base = { scenarioTitle: '作品', kind: 'open' as const, date: '2026-12-22', startTime: '13:00' }

describe('calendarEventHasEnded', () => {
  it('終了時刻（JST）の前は false、過ぎたら true', () => {
    const ev = { ...base, endTime: '16:30' }
    expect(calendarEventHasEnded(ev, new Date('2026-12-22T07:29:00Z'))).toBe(false) // 16:29 JST
    expect(calendarEventHasEnded(ev, new Date('2026-12-22T07:30:00Z'))).toBe(true) // 16:30 JST
  })

  it('終了時刻が無ければ所要時間、それも無ければ 3 時間で判定する', () => {
    expect(calendarEventHasEnded({ ...base, durationMinutes: 120 }, new Date('2026-12-22T06:00:00Z'))).toBe(true) // 15:00 JST
    expect(calendarEventHasEnded(base, new Date('2026-12-22T06:59:00Z'))).toBe(false) // 15:59 JST
    expect(calendarEventHasEnded(base, new Date('2026-12-22T07:00:00Z'))).toBe(true) // 16:00 JST
  })

  it('日をまたぐ公演は翌日の終了時刻まで出す', () => {
    const ev = { ...base, startTime: '22:00', endTime: '01:00' }
    expect(calendarEventHasEnded(ev, new Date('2026-12-22T15:30:00Z'))).toBe(false) // 23日 0:30 JST
    expect(calendarEventHasEnded(ev, new Date('2026-12-22T16:00:00Z'))).toBe(true) // 23日 1:00 JST
  })

  it('開演時刻が読めないときは隠さない', () => {
    expect(calendarEventHasEnded({ ...base, startTime: '' }, new Date('2030-01-01T00:00:00Z'))).toBe(false)
  })
})
