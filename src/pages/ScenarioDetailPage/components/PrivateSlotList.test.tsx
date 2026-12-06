// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PrivateSlotList, type PrivateSlotListProps } from './PrivateSlotList'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

const slot = (label: '午前' | '午後' | '夜', startTime: string, endTime: string) =>
  ({ key: label === '午前' ? 'morning' : label === '午後' ? 'afternoon' : 'evening', label, startTime, endTime }) as never

const base: PrivateSlotListProps = {
  stores: [{ id: 'a', name: '高田馬場店', short_name: '馬場' }, { id: 'b', name: '大久保店', short_name: '大久保' }],
  selectedStoreIds: ['a', 'b'],
  currentMonth: new Date(2030, 0, 1), onMonthChange: () => {}, isPrevMonthDisabled: true,
  availableDates: ['2030-01-10', '2030-01-20'],
  slotAvailability: {
    slotsByDate: {
      '2030-01-10': [slot('夜', '19:00', '23:00')],
      '2030-01-20': [slot('午後', '13:00', '17:00'), slot('夜', '19:00', '23:00')],
    },
    unavailableReasons: { '2030-01-20-午後': '他の公演と重なります' },
  },
  slotStoreIds: { '2030-01-20-夜': ['a', 'b'] },
  selectedSlots: [], onSlotToggle: () => {}, maxSelections: 6,
  isTooSoon: (d) => d < '2030-01-15',
}

it('締切を過ぎた日と選べない枠は出さず、申し込める枠だけを店舗名つきで並べる', async () => {
  await act(async () => root.render(<PrivateSlotList {...base} />))
  const days = host.querySelectorAll('[data-testid="private-slot-day"]')
  expect(days).toHaveLength(1)
  expect(days[0].textContent).toContain('19:00〜23:00')
  expect(days[0].textContent).not.toContain('13:00')
  expect(days[0].textContent).toContain('馬場')
  expect(days[0].textContent).toContain('大久保')
})

it('押すと候補に入り、選んだ枠は「第N希望」と出す', async () => {
  const toggle = vi.fn()
  await act(async () => root.render(<PrivateSlotList {...base} onSlotToggle={toggle} />))
  await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="private-slot-day"] button')!.click())
  expect(toggle).toHaveBeenCalledWith('2030-01-20', expect.objectContaining({ label: '夜' }))
  await act(async () => root.render(<PrivateSlotList {...base} selectedSlots={[{ date: '2030-01-20', slot: slot('夜', '19:00', '23:00') }]} />))
  expect(host.textContent).toContain('第1希望')
})

it('開いた月に申し込める枠が無いときは次の月へ自動で送る', async () => {
  const change = vi.fn()
  await act(async () => root.render(<PrivateSlotList {...base} onMonthChange={change} isTooSoon={() => true} />))
  expect(change).toHaveBeenCalledWith(1)
  expect(host.querySelector('[data-testid="private-slot-list-empty"]')).not.toBeNull()
})
