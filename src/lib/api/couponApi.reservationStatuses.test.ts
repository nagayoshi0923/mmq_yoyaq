import { describe, expect, it, vi } from 'vitest'

const get = vi.hoisted(() => vi.fn())
vi.mock('../apiClient', () => ({ apiClient: { get }, ApiClientError: class extends Error {} }))
vi.mock('@/utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }))

import { getReservationCouponStatuses } from './couponApi'

describe('getReservationCouponStatuses（#1148）', () => {
  it('取得に失敗したら「クーポンなし」にせず、失敗として返す', async () => {
    get.mockRejectedValueOnce(new Error('500'))
    await expect(getReservationCouponStatuses(['r1'])).rejects.toThrow('500')
  })
  it('予約が無ければ通信しない', async () => {
    get.mockClear()
    await expect(getReservationCouponStatuses([])).resolves.toEqual([])
    expect(get).not.toHaveBeenCalled()
  })
})
