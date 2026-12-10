// @vitest-environment jsdom
/**
 * 申込シートを開いたまま読み直しが起きたとき（#1173 P2）。
 * - 送る直前に候補の時刻が変わっていたら、店舗ごとの空きも読み直す
 * - 希望店舗の読み直し中に一時的に空の一覧が来ても、選んでいた店舗を外さない
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import type { PrivateGroup } from '@/types'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }))
vi.mock('@/lib/api/privateGroupPageReadApi', () => ({ privateGroupPageReadApi: { findOwnCustomerPhone: async () => ({ data: { phone: '09012345678' } }) } }))
vi.mock('@/pages/ScenarioDetailPage/components/BookingNotice', () => ({ BookingNotice: () => <div data-testid="notice">注意事項</div> }))
vi.mock('../useGroupScenarioInfo', () => ({
  useGroupScenarioInfo: () => ({ data: { orgSlug: 'qw', stores: [], scenario: { playerMin: 4, playerMax: 6, hasPreReading: false, participationFee: 4500, participationCosts: [] } } }),
}))
const availability = {
  taka: { '2026-10-23|afternoon': { available: true, reason: null }, '2026-10-30|afternoon': { available: true, reason: null } },
  otsuka: { '2026-10-23|afternoon': { available: true, reason: null }, '2026-10-30|afternoon': { available: true, reason: null } },
  shibuya: { '2026-10-23|afternoon': { available: true, reason: null }, '2026-10-30|afternoon': { available: true, reason: null } },
}
vi.mock('./useStoreAvailability', () => ({ useStoreAvailability: () => ({ availability, loading: false, refreshing: false }) }))
const submit = vi.fn()
vi.mock('../../submitBookingRequest', () => ({ submitGroupBookingRequest: (...a: unknown[]) => submit(...a) }))

import { BookingRequestSheet } from './BookingRequestSheet'

const member = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, group_id: 'g', user_id: `u-${id}`, guest_name: null, guest_email: null, guest_phone: null, is_organizer: false, status: 'joined', joined_at: null, created_at: '2026-10-01', users: { id: `u-${id}`, email: `${id}@x`, nickname: name }, ...extra })
const cand = (id: string, date: string, responses: Array<[string, 'ok' | 'maybe' | 'ng']>) => ({
  id, group_id: 'g', date, time_slot: '午後', start_time: '13:00:00', end_time: '18:00:00', order_num: 1, created_at: '',
  responses: responses.map(([m, r]) => ({ id: `${id}-${m}`, group_id: 'g', member_id: m, candidate_date_id: id, response: r, created_at: '', updated_at: '' })),
})
const group = {
  id: 'g', organization_id: 'org', scenario_master_id: 'sc', status: 'gathering',
  members: [member('ichi', 'いちこ', { is_organizer: true }), member('jiro', '二郎'), member('sabu', '三郎'), member('shiro', '四郎')],
  candidate_dates: [
    cand('c30', '2026-10-30', [['ichi', 'ok'], ['jiro', 'ok'], ['sabu', 'maybe'], ['shiro', 'ok']]),
    cand('c23', '2026-10-23', [['ichi', 'ok'], ['jiro', 'ok'], ['sabu', 'ok'], ['shiro', 'ok']]),
  ],
} as unknown as PrivateGroup
const TWO = [{ id: 'taka', name: '高田馬場店' }, { id: 'otsuka', name: '大塚店' }]

beforeEach(() => { submit.mockReset(); Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }) })

function mount() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const onCandidatesChanged = vi.fn()
  const show = async (stores: Array<{ id: string; name: string }>) => {
    await act(async () => root.render(
      <QueryClientProvider client={client}>
        <BookingRequestSheet
          group={group as never}
          myMemberId="ichi"
          user={{ id: 'u-ichi', email: 'i@x' }}
          scenarioTitle="告別詩"
          playerRange={{ min: 4, max: 6 }}
          preferredStores={stores}
          organizerMember={undefined}
          canMutateSchedule
          isCustomHoliday={() => false}
          onClose={vi.fn()}
          onSubmitted={vi.fn()}
          onCandidatesChanged={onCandidatesChanged}
        />
      </QueryClientProvider>,
    ))
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  }
  return { host, root, client, show, onCandidatesChanged }
}
const click = async (el: Element | null | undefined) => { await act(async () => { (el as HTMLElement).click() }) }
const pressed = (host: HTMLElement, name: string) => [...host.querySelectorAll('[data-testid="request-store"]')].find(b => b.textContent?.startsWith(name))?.getAttribute('aria-pressed')

it('送る直前に候補の時刻が変わっていたら、グループと一緒に店舗ごとの空きも読み直す', async () => {
  const { host, root, client, show, onCandidatesChanged } = mount()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  try {
    await show(TWO)
    await click(host.querySelector('[data-testid="request-next"]'))
    await click(host.querySelector('#request-agree'))
    submit.mockImplementation(async (ctx: { onCandidateTimesChanged?: () => void }) => { ctx.onCandidateTimesChanged?.(); return false })
    await click(host.querySelector('[data-testid="request-submit"]'))
    expect(onCandidatesChanged).toHaveBeenCalledTimes(1)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['request-sheet-store-availability'] })
  } finally { await act(async () => root.unmount()) }
})

it('希望店舗の読み直し中に一時的に空の一覧が来ても、選んでいた店舗は選んだまま・外した店舗は外したまま', async () => {
  const { host, root, show } = mount()
  try {
    await show(TWO)
    expect(pressed(host, '高田馬場店')).toBe('true')
    await click([...host.querySelectorAll('[data-testid="request-store"]')].find(b => b.textContent?.startsWith('大塚店')))
    expect(pressed(host, '大塚店')).toBe('false')
    // 別タブで希望店舗が変わり、読み直し中は空の一覧 → 読み終わると新しい一覧
    await show([])
    await show([...TWO, { id: 'shibuya', name: '渋谷店' }])
    expect(pressed(host, '高田馬場店')).toBe('true')
    expect(pressed(host, '大塚店')).toBe('false')
    expect(pressed(host, '渋谷店')).toBe('true')
  } finally { await act(async () => root.unmount()) }
})
