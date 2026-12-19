// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import type { PrivateGroup } from '@/types'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }))
vi.mock('@/lib/api/privateGroupPageReadApi', () => ({ privateGroupPageReadApi: { findOwnCustomerPhone: async () => ({ data: { phone: '09012345678' } }) } }))
vi.mock('@/pages/ScenarioDetailPage/components/BookingNotice', () => ({ BookingNotice: () => <div data-testid="notice">注意事項</div> }))
const range = vi.hoisted(() => ({ playerMin: 4, playerMax: 6 }))
vi.mock('../useGroupScenarioInfo', () => ({
  useGroupScenarioInfo: () => ({ data: { orgSlug: 'qw', stores: [], scenario: { ...range, hasPreReading: false, participationFee: 4500, participationCosts: [] } } }),
}))
const availability = {
  taka: { '2026-10-23|afternoon': { available: true, reason: null }, '2026-10-30|afternoon': { available: true, reason: null }, '2026-10-29|evening': { available: true, reason: null } },
  otsuka: { '2026-10-23|afternoon': { available: false, reason: '他の公演と重なります' }, '2026-10-30|afternoon': { available: false, reason: '他の公演と重なります' }, '2026-10-29|evening': { available: true, reason: null } },
}
const avail = vi.hoisted(() => ({ loading: false }))
vi.mock('./useStoreAvailability', () => ({ useStoreAvailability: () => ({ availability: avail.loading ? null : availability, loading: avail.loading }) }))
const submit = vi.fn()
vi.mock('../../submitBookingRequest', () => ({ submitGroupBookingRequest: (...a: unknown[]) => submit(...a) }))

import { BookingRequestSheet } from './BookingRequestSheet'

const member = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, group_id: 'g', user_id: `u-${id}`, guest_name: null, guest_email: null, guest_phone: null, is_organizer: false, status: 'joined', joined_at: null, created_at: '2026-10-01', users: { id: `u-${id}`, email: `${id}@x`, nickname: name }, ...extra })
const cand = (id: string, date: string, slot: string, start: string, end: string, responses: Array<[string, 'ok' | 'maybe' | 'ng']>) => ({
  id, group_id: 'g', date, time_slot: slot, start_time: start, end_time: end, order_num: 1, created_at: '',
  responses: responses.map(([m, r]) => ({ id: `${id}-${m}`, group_id: 'g', member_id: m, candidate_date_id: id, response: r, created_at: '', updated_at: '' })),
})
const group = {
  id: 'g', organization_id: 'org', scenario_master_id: 'sc', status: 'gathering',
  members: [member('ichi', 'いちこ', { is_organizer: true }), member('jiro', '二郎'), member('sabu', '三郎'), member('shiro', '四郎')],
  candidate_dates: [
    cand('c30', '2026-10-30', '午後', '13:00:00', '18:00:00', [['ichi', 'ok'], ['jiro', 'ok'], ['sabu', 'maybe'], ['shiro', 'ok']]),
    cand('c29', '2026-10-29', '夜', '18:00:00', '23:00:00', [['ichi', 'maybe'], ['jiro', 'ng'], ['sabu', 'ok'], ['shiro', 'ok']]),
    cand('c23', '2026-10-23', '午後', '13:00:00', '18:00:00', [['ichi', 'ok'], ['jiro', 'ok'], ['sabu', 'ok'], ['shiro', 'ok']]),
  ],
} as unknown as PrivateGroup

beforeEach(() => { submit.mockReset(); avail.loading = false; range.playerMin = 4; range.playerMax = 6; Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }) })

async function render() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const onClose = vi.fn(), onSubmitted = vi.fn(), onCandidatesChanged = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => root.render(
    <QueryClientProvider client={client}>
      <BookingRequestSheet
        group={group as never}
        myMemberId="ichi"
        user={{ id: 'u-ichi', email: 'i@x' }}
        scenarioTitle="告別詩"
        playerRange={{ min: 4, max: 6 }}
        preferredStores={[{ id: 'taka', name: '高田馬場店' }, { id: 'otsuka', name: '大塚店' }]}
        organizerMember={undefined}
        canMutateSchedule
        isCustomHoliday={() => false}
        onClose={onClose}
        onSubmitted={onSubmitted}
        onCandidatesChanged={onCandidatesChanged}
      />
    </QueryClientProvider>,
  ))
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  return { host, root, onClose, onSubmitted, onCandidatesChanged }
}
const rows = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('[data-testid="request-candidate"]')]
const click = async (el: Element | null | undefined) => { await act(async () => { (el as HTMLElement).click() }) }

it('選んだ候補日のどれかが送る店舗のどこにも空きが無いときは、確認へ進ませない（#1043 P2）', async () => {
  const { host, root } = await render()
  try {
    await click(rows(host)[2])
    const stores = () => [...host.querySelectorAll<HTMLButtonElement>('[data-testid="request-store"]')]
    expect(stores()[1].disabled).toBe(false)
    expect((host.querySelector('[data-testid="request-next"]') as HTMLButtonElement).disabled).toBe(false)
    // 高田馬場店を外すと、大塚店だけでは 10/23・10/30 が空きなし
    await click(stores()[0])
    expect((host.querySelector('[data-testid="request-next"]') as HTMLButtonElement).disabled).toBe(true)
    expect(host.querySelector('[data-testid="request-store-gap"]')!.textContent).toContain('店舗を足すか、その候補日を外してください')
    await click(stores()[0])
    expect((host.querySelector('[data-testid="request-next"]') as HTMLButtonElement).disabled).toBe(false)
    expect(host.querySelector('[data-testid="request-store-gap"]')).toBeNull()
  } finally { await act(async () => root.unmount()) }
})
