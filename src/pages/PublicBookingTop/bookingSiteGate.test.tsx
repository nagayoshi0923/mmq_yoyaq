// @vitest-environment jsdom
// 予約サイトの公開承認前（none / pending）は、お客様には「準備中」、その組織のスタッフと MMQ 運営には注意書き付きで見せる（架空の組織）
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  booking: {} as Record<string, unknown>,
  auth: { isStaff: false, user: null } as { isStaff: boolean; user: { role: string } | null },
  viewerOrg: null as { id: string; is_license_manager: boolean } | null,
}))
vi.mock('@/components/public-top/FeatureBannerSection', () => ({ FeatureBannerSection: () => null }))
vi.mock('./hooks/useNewArrivalNextEvents', () => ({ useNewArrivalNextEvents: () => ({ events: [], stateOf: () => 'ready', retry: () => {} }) }))
vi.mock('./hooks/useBookingData', () => ({ useBookingData: () => m.booking }))
vi.mock('./hooks/useStoreTopPerformances', () => ({ useStoreTopPerformances: () => ({ performances: [], storeOptions: [], nextDates: new Map() }) }))
vi.mock('./components/top/StoreSearchSection', () => ({ StoreSearchSection: () => null }))
vi.mock('@/lib/api', () => ({ scenarioApi: { getPublic: vi.fn().mockResolvedValue([]) } }))
vi.mock('@/lib/api/publicBookingReadApi', () => ({ publicBookingReadApi: { listPrivatePauses: vi.fn().mockResolvedValue({ data: [], error: null }) } }))
vi.mock('@/lib/api/scheduleHookReadApi', () => ({ privateBookingSlotReadApi: { getEffectiveDeadlineDays: vi.fn().mockResolvedValue({ data: 1, error: null }), getEffectiveHorizonDays: vi.fn().mockResolvedValue({ data: 60, error: null }) } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => m.auth }))
vi.mock('@/hooks/useOrganization', () => ({ useOrganization: () => ({ organization: m.viewerOrg }) }))
vi.mock('@/components/layout/Header', () => ({ Header: () => null }))
vi.mock('@/components/layout/NavigationBar', () => ({ NavigationBar: () => null }))
vi.mock('@/components/layout/Footer', () => ({ Footer: () => null }))
vi.mock('@/components/seo/JsonLd', () => ({ JsonLd: () => null }))
vi.mock('@/hooks/usePageMeta', () => ({ usePageMeta: vi.fn() }))
vi.mock('@/contexts/RouteScrollRestorationContext', () => ({ useReportRouteScrollRestoration: vi.fn() }))
vi.mock('@/hooks/useScrollRestoration', () => ({ saveScrollPositionForCurrentUrl: vi.fn() }))
vi.mock('@/components/public-top/useScenarioMarks', () => ({ useScenarioMarks: () => ({ marks: null, dialog: null }) }))
import { PublicBookingTop } from './index'

function booking(status: string | null) {
  return {
    scenarios: [], allEvents: [], blockedSlots: [], stores: [], privateBookingDeadlineDays: 14,
    isLoading: false, isFetching: false, loadData: () => Promise.resolve(), organizationNotFound: false,
    organizationId: 'org-new', organizationName: '新しいお店', organizationHeaderImageUrl: null,
    organizationPublicBookingHeroDescription: 'x', organizationThemeColor: null, organizationBookingSiteStatus: status,
  }
}

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Element.prototype.scrollIntoView = vi.fn()
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  m.auth = { isStaff: false, user: null }
  m.viewerOrg = null
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.clearAllMocks() })

async function show(status: string | null) {
  m.booking = booking(status)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => root.render(
    <QueryClientProvider client={client}><MemoryRouter><PublicBookingTop organizationSlug="new-shop" /></MemoryRouter></QueryClientProvider>,
  ))
}

describe('予約サイトの公開承認', () => {
  it('承認前はお客様に「準備中」だけを出す', async () => {
    await show('none')
    expect(host.textContent).toContain('新しいお店の予約サイトは準備中です')
  })

  it('申請中もお客様には「準備中」', async () => {
    await show('pending')
    expect(host.textContent).toContain('準備中です')
  })

  it('別の組織のスタッフにも「準備中」', async () => {
    m.auth = { isStaff: true, user: { role: 'admin' } }
    m.viewerOrg = { id: 'org-other', is_license_manager: false }
    await show('none')
    expect(host.textContent).toContain('準備中です')
  })

  it('その組織のスタッフには注意書き付きで予約サイトを見せる', async () => {
    m.auth = { isStaff: true, user: { role: 'admin' } }
    m.viewerOrg = { id: 'org-new', is_license_manager: false }
    await show('none')
    expect(host.textContent).not.toContain('準備中です')
    expect(host.textContent).toContain('組織のスタッフにだけ見えています')
  })

  it('MMQ 運営（ライセンス管理組織の管理者）にも見せる', async () => {
    m.auth = { isStaff: true, user: { role: 'admin' } }
    m.viewerOrg = { id: 'org-qw', is_license_manager: true }
    await show('pending')
    expect(host.textContent).toContain('公開の申請中です')
  })

  it('承認済みは誰にでも普通に見せる（注意書きなし）', async () => {
    await show('approved')
    expect(host.textContent).not.toContain('準備中です')
    expect(host.textContent).not.toContain('組織のスタッフにだけ見えています')
  })
})
