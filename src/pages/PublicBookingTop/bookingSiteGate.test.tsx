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

// 2027-01-03 えいきち決定: 承認前（none / pending）の店のページはお客様にも見せ、MMQ運営の確認前だと分かる帯を出す。
// 運営が公開を止めた店（suspended）だけ、お客様には「公開を停止しています」を出す
describe('予約サイトの公開承認', () => {
  it('承認前もお客様に予約サイトを見せ、MMQ運営の確認前だと分かる帯を出す', async () => {
    await show('none')
    expect(host.textContent).not.toContain('公開を停止しています')
    expect(host.textContent).toContain('MMQ運営の確認前のため、MMQトップや作品一覧にはまだ載っていません')
  })

  it('申請中もお客様に見せ、同じ帯を出す', async () => {
    await show('pending')
    expect(host.textContent).toContain('MMQ運営の確認前のため')
  })

  it('別の組織のスタッフにはお客様と同じ帯', async () => {
    m.auth = { isStaff: true, user: { role: 'admin' } }
    m.viewerOrg = { id: 'org-other', is_license_manager: false }
    await show('none')
    expect(host.textContent).toContain('MMQ運営の確認前のため')
  })

  it('その組織のスタッフには、公開されていることと掲載の申請のしかたを出す', async () => {
    m.auth = { isStaff: true, user: { role: 'admin' } }
    m.viewerOrg = { id: 'org-new', is_license_manager: false }
    await show('none')
    expect(host.textContent).toContain('この予約サイトはお客様に公開されています')
    expect(host.textContent).toContain('設定 → 組織情報 から申請してください')
  })

  it('MMQ 運営（ライセンス管理組織の管理者）には申請中を出す', async () => {
    m.auth = { isStaff: true, user: { role: 'admin' } }
    m.viewerOrg = { id: 'org-qw', is_license_manager: true }
    await show('pending')
    expect(host.textContent).toContain('MMQ運営の確認待ちです')
  })

  it('公開停止はお客様に「公開を停止しています」だけを出す', async () => {
    await show('suspended')
    expect(host.textContent).toContain('新しいお店の予約サイトは公開を停止しています')
  })

  it('公開停止でも、その組織のスタッフには注意書き付きで見せる', async () => {
    m.auth = { isStaff: true, user: { role: 'admin' } }
    m.viewerOrg = { id: 'org-new', is_license_manager: false }
    await show('suspended')
    expect(host.textContent).not.toContain('新しいお店の予約サイトは公開を停止しています')
    expect(host.textContent).toContain('MMQ運営が公開を停止しています')
  })

  it('承認済みは誰にでも普通に見せる（帯なし）', async () => {
    await show('approved')
    expect(host.textContent).not.toContain('公開を停止しています')
    expect(host.textContent).not.toContain('MMQ運営の確認前')
  })
})
