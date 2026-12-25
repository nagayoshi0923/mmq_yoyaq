import { describe, expect, it } from 'vitest'
import type { ScheduleEvent } from '@/types/schedule'
import { getCategoryCounts } from './scheduleUtils'

const ev = (category: string, is_cancelled = false): ScheduleEvent =>
  ({ id: `${category}-${Math.random()}`, category, is_cancelled, scenario: '作品', gms: ['GM'] }) as unknown as ScheduleEvent

describe('getCategoryCounts', () => {
  it('公演数は中止を除き、中止はカテゴリごとに別に数える', () => {
    const counts = getCategoryCounts([
      ev('open'), ev('open'), ev('open', true),
      ev('private'), ev('private', true), ev('private', true),
      ev('gmtest', true),
    ])
    expect(counts.all).toBe(3)
    expect(counts.open).toBe(2)
    expect(counts.private).toBe(1)
    expect(counts.gmtest).toBe(0)
    expect(counts.cancelled).toBe(4)
    expect(counts.cancelled_open).toBe(1)
    expect(counts.cancelled_private).toBe(2)
    expect(counts.cancelled_gmtest).toBe(1)
  })
})
