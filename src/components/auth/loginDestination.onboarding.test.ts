import { describe, it, expect, vi, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  profile: vi.fn(),
  org: vi.fn(),
  staff: vi.fn(),
}))

vi.mock('@/lib/api/organizationReadApi', () => ({
  loginProfileReadApi: {
    findUserProfile: mocks.profile,
    findStaffWithOrganizationSlug: mocks.staff,
    findStaffOnly: vi.fn(),
  },
  organizationReadApi: { findSlugById: mocks.org },
}))

import { resolveLoginDestination } from './loginDestination'

describe('resolveLoginDestination: 登録したばかりの店の管理者', () => {
  beforeEach(() => {
    mocks.profile.mockResolvedValue({ data: { organization_id: 'o1', role: 'admin' }, error: null })
    mocks.staff.mockResolvedValue({ data: { organization_id: 'o1', role: ['管理者'], organizations: { slug: 'new-shop' } }, error: null })
  })

  it('予約サイトの公開前ならダッシュボード（最初の手順）へ', async () => {
    mocks.org.mockResolvedValue({ data: { slug: 'new-shop', booking_site_status: 'none' }, error: null })
    const d = await resolveLoginDestination('u1', { returnUrl: null, pathSlug: null })
    expect(d.path).toBe('/new-shop/dashboard')
  })

  it('申請中もダッシュボードへ', async () => {
    mocks.org.mockResolvedValue({ data: { slug: 'new-shop', booking_site_status: 'pending' }, error: null })
    const d = await resolveLoginDestination('u1', { returnUrl: null, pathSlug: null })
    expect(d.path).toBe('/new-shop/dashboard')
  })

  it('公開済みの店は従来どおりスケジュールへ', async () => {
    mocks.org.mockResolvedValue({ data: { slug: 'new-shop', booking_site_status: 'approved' }, error: null })
    const d = await resolveLoginDestination('u1', { returnUrl: null, pathSlug: null })
    expect(d.path).toBe('/new-shop/schedule')
  })

  it('スタッフは公開前でもスケジュールへ', async () => {
    mocks.profile.mockResolvedValue({ data: { organization_id: 'o1', role: 'staff' }, error: null })
    mocks.org.mockResolvedValue({ data: { slug: 'new-shop', booking_site_status: 'none' }, error: null })
    const d = await resolveLoginDestination('u1', { returnUrl: null, pathSlug: null })
    expect(d.path).toBe('/new-shop/schedule')
  })
})
