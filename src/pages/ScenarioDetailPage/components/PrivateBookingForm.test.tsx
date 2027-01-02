// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const seen = vi.hoisted(() => ({ grid: {} as Record<string, unknown>, store: {} as Record<string, unknown> }))
vi.mock('@/components/private-booking/PrivateBookingSlotGrid', () => ({ PrivateBookingSlotGrid: (p: Record<string, unknown>) => { seen.grid = p; return <div data-testid="slot-grid" /> } }))
vi.mock('./StoreSelector', () => ({ StoreSelector: (p: Record<string, unknown>) => { seen.store = p; return <div /> } }))
vi.mock('./BookingNotice', () => ({ BookingNotice: () => <div /> }))
import { PrivateBookingForm } from './PrivateBookingForm'
import { PrivateBookingPanel } from './PrivateBookingPanel'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

const formProps = {
  stores: [{ id: 's1', name: '大塚店', short_name: '大塚' }],
  selectedStoreIds: ['s1'], onStoreIdsChange: () => {}, currentMonth: new Date(2030, 0, 1), onMonthChange: () => {},
  availableDates: ['2030-01-20'], slotAvailability: { slotsByDate: {}, unavailableReasons: {} },
  selectedSlots: [], onTimeSlotToggle: () => {}, maxSelections: 6,
}

it('空き状況を読めなかったときは「空きなし」に見える枠を出さず、赤い案内と再読み込みを出す（Codex staging 点検）', async () => {
  const retry = vi.fn()
  await act(async () => root.render(<PrivateBookingForm {...formProps} availabilityError="読めませんでした" onRetryAvailability={retry} />))
  expect(host.querySelector('[data-testid="slot-grid"]')).toBeNull()
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('空き状況を読み込めませんでした。通信を確認して再読み込みしてください')
  const button = host.querySelector<HTMLButtonElement>('[data-testid="private-booking-availability-retry"]')!
  expect(button.textContent).toContain('空き状況を再読み込み')
  await act(async () => button.click())
  expect(retry).toHaveBeenCalledTimes(1)
})

it('希望店舗はバッジで並べ、他の公演と重なる枠は「満席」で出す（QW-20261022-001）', async () => {
  await act(async () => root.render(<PrivateBookingForm {...formProps} />))
  expect(seen.store.selectedDisplay).toBe('badges')
  expect(seen.grid.conflictAsFull).toBe(true)
})

it('読めているときは枠を出し、案内は出さない', async () => {
  await act(async () => root.render(<PrivateBookingForm {...formProps} availabilityError={null} onRetryAvailability={() => {}} />))
  expect(host.querySelector('[data-testid="slot-grid"]')).not.toBeNull()
  expect(host.querySelector('[data-testid="private-booking-availability-error"]')).toBeNull()
})

it('受付範囲を読めなかったときは枠を出さず、再試行を出す。読めたら枠を出す（Codex 点検 不具合 5）', async () => {
  const retry = vi.fn()
  await act(async () => root.render(<PrivateBookingForm {...formProps} horizon={{ days: null, loading: false, failed: true, retry }} />))
  expect(host.querySelector('[data-testid="slot-grid"]')).toBeNull()
  expect(host.querySelector('[data-testid="private-booking-horizon-failed"]')!.textContent).toContain('受付範囲を確認できませんでした')
  await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="private-booking-horizon-retry"]')!.click())
  expect(retry).toHaveBeenCalledTimes(1)
  await act(async () => root.render(<PrivateBookingForm {...formProps} horizon={{ days: null, loading: true, failed: false, retry }} />))
  expect(host.querySelector('[data-testid="slot-grid"]')).toBeNull()
  expect(host.textContent).toContain('受付範囲を確認しています')
  await act(async () => root.render(<PrivateBookingForm {...formProps} horizon={{ days: 90, loading: false, failed: false, retry }} />))
  expect(host.querySelector('[data-testid="slot-grid"]')).not.toBeNull()
})

it('料金パネルの「まずはメンバーを招待して貸切グループを作成」も選んでいる希望店舗を引き継ぐ', async () => {
  let path = ''
  function Where() { const l = useLocation(); path = l.pathname + l.search; return null }
  await act(async () => root.render(
    <MemoryRouter initialEntries={['/queens-waltz/scenario/x']}>
      <Routes>
        <Route path="/queens-waltz/scenario/x" element={<PrivateBookingPanel participationFee={4000} maxParticipants={6} selectedTimeSlotsCount={0}
          isLoggedIn onRequestBooking={() => {}} scenarioId="m1" organizationSlug="queens-waltz" preferredStoreIds={['s1', 's2']} />} />
        <Route path="/group/create" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  ))
  const button = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('まずはメンバーを招待して貸切グループを作成'))!
  await act(async () => button.click())
  expect(path).toBe('/group/create?scenarioId=m1&org=queens-waltz&mode=no-dates&stores=s1,s2')
})

it('「土日祝だけ」で土日祝の日だけ、「朝・昼・夜」で選んだ時間帯の列だけを表に渡す（全部は外せない）', async () => {
  // 2030-01-19 は土曜、2030-01-21 は月曜
  await act(async () => root.render(<PrivateBookingForm {...formProps} availableDates={['2030-01-19', '2030-01-21']} />))
  expect(seen.grid.availableDates).toEqual(['2030-01-19', '2030-01-21'])
  expect(seen.grid.columns).toEqual(['午前', '午後', '夜'])
  const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('[data-testid="private-booking-filters"] button')]
  const press = async (text: string) => act(async () => buttons().find((b) => b.textContent === text)!.click())
  await press('土日祝だけ')
  expect(seen.grid.availableDates).toEqual(['2030-01-19'])
  await press('朝')
  await press('昼')
  expect(seen.grid.columns).toEqual(['夜'])
  await press('夜')
  expect(seen.grid.columns).toEqual(['夜'])
  await press('朝')
  expect(seen.grid.columns).toEqual(['午前', '夜'])
})

it('絞り込みで表から消えた候補は選択からも外す（土日祝だけ・時間帯。えいきち 2027-01-03）', async () => {
  // 2030-01-19 は土曜、2030-01-21 は月曜
  const onTimeSlotToggle = vi.fn()
  const sat = { date: '2030-01-19', slot: { label: '午後', startTime: '14:00', endTime: '18:00' } }
  const mon = { date: '2030-01-21', slot: { label: '夜', startTime: '19:00', endTime: '23:00' } }
  await act(async () => root.render(<PrivateBookingForm {...formProps} availableDates={['2030-01-19', '2030-01-21']} selectedSlots={[sat, mon]} onTimeSlotToggle={onTimeSlotToggle} />))
  const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('[data-testid="private-booking-filters"] button')]
  const press = async (text: string) => act(async () => buttons().find((b) => b.textContent === text)!.click())
  await press('土日祝だけ')
  expect(onTimeSlotToggle).toHaveBeenCalledTimes(1)
  expect(onTimeSlotToggle).toHaveBeenCalledWith(mon.date, mon.slot)
  onTimeSlotToggle.mockClear()
  await press('昼')
  expect(onTimeSlotToggle).toHaveBeenCalledWith(sat.date, sat.slot)
})

it('貸切の候補が 0 件なら、ログイン前でもボタンを押せない（えいきち 2027-01-03）', async () => {
  const onRequestBooking = vi.fn()
  const render = (count: number) => root.render(
    <MemoryRouter><PrivateBookingPanel participationFee={4000} maxParticipants={6} selectedTimeSlotsCount={count} isLoggedIn={false} onRequestBooking={onRequestBooking} scenarioId="m1" /></MemoryRouter>,
  )
  const main = () => [...host.querySelectorAll('button')].at(-1)!
  await act(async () => render(0))
  expect(main().textContent).toBe('候補日時を選択してください')
  expect(main().disabled).toBe(true)
  await act(async () => render(2))
  expect(main().textContent).toBe('ログインして貸切リクエスト')
  expect(main().disabled).toBe(false)
})

it('windowDays を渡すと申し込める最初の日から 2 週間ずつ出し、「次の2週間を見る」で広げる（組織トップの貸切タブ。えいきち 2026-12-09）', async () => {
  const days = Array.from({ length: 31 }, (_, i) => `2030-01-${String(i + 1).padStart(2, '0')}`)
  await act(async () => root.render(<PrivateBookingForm {...formProps} availableDates={days} deadlineDays={0} windowDays={14} />))
  expect(seen.grid.availableDates).toEqual(days.slice(0, 14))
  const next = () => host.querySelector<HTMLButtonElement>('[data-testid="private-booking-next-window"]')
  await act(async () => next()!.click())
  expect(seen.grid.availableDates).toEqual(days.slice(0, 28))
  await act(async () => next()!.click())
  expect(seen.grid.availableDates).toEqual(days)
  expect(next()).toBeNull()
})

it('windowDays なし（作品ページ）は月の全日を出し、「次の2週間を見る」は出さない', async () => {
  const days = ['2030-01-01', '2030-01-20', '2030-01-31']
  await act(async () => root.render(<PrivateBookingForm {...formProps} availableDates={days} />))
  expect(seen.grid.availableDates).toEqual(days)
  expect(host.querySelector('[data-testid="private-booking-next-window"]')).toBeNull()
})

it('storeDisplay="pills" は希望店舗を全部チップで並べ、押すとその店舗を付け外し、「すべて」で全店舗（組織トップ。えいきち 2026-12-09）', async () => {
  const onStoreIdsChange = vi.fn()
  const stores = [{ id: 's1', name: '大塚店', short_name: '大塚' }, { id: 's2', name: '高田馬場店', short_name: '馬場' }]
  await act(async () => root.render(<PrivateBookingForm {...formProps} stores={stores} selectedStoreIds={['s1']} onStoreIdsChange={onStoreIdsChange} storeDisplay="pills" />))
  const pills = [...host.querySelectorAll<HTMLButtonElement>('[data-testid="private-store-pills"] button')]
  expect(pills.map((b) => b.textContent)).toEqual(['すべて', '大塚店', '高田馬場店'])
  expect(pills.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
  await act(async () => pills[2].click())
  expect(onStoreIdsChange).toHaveBeenLastCalledWith(['s1', 's2'])
  await act(async () => pills[1].click())
  expect(onStoreIdsChange).toHaveBeenLastCalledWith([])
  await act(async () => pills[0].click())
  expect(onStoreIdsChange).toHaveBeenLastCalledWith(['s1', 's2'])
})
