import { describe, expect, it } from 'vitest'
import { meetingDateTimeOf } from './meetingDate'

describe('meetingDateTimeOf', () => {
  it('ふつうの開演は同じ日の 10 分前', () => {
    expect(meetingDateTimeOf('2026-10-11', '14:00:00')).toEqual({ date: '2026-10-11', time: '13:50', previousDay: false })
  })

  it('0:00〜0:09 開演は前日の夜に集合する', () => {
    expect(meetingDateTimeOf('2026-10-11', '00:05')).toEqual({ date: '2026-10-10', time: '23:55', previousDay: true })
    expect(meetingDateTimeOf('2027-01-01', '00:00')).toEqual({ date: '2026-12-31', time: '23:50', previousDay: true })
    expect(meetingDateTimeOf('2028-03-01', '00:09')).toEqual({ date: '2028-02-29', time: '23:59', previousDay: true })
  })

  it('0:10 開演は同じ日の 0:00 集合', () => {
    expect(meetingDateTimeOf('2026-10-11', '00:10')).toEqual({ date: '2026-10-11', time: '00:00', previousDay: false })
  })

  it('日付か時刻が無ければ null', () => {
    expect(meetingDateTimeOf(null, '14:00')).toBeNull()
    expect(meetingDateTimeOf('2026-10-11', null)).toBeNull()
  })
})
