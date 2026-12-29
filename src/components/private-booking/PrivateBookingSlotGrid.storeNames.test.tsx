// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
import { PrivateBookingSlotGrid } from './PrivateBookingSlotGrid'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

const slots = {
  '2030-01-20': [
    { key: 'afternoon', label: '午後', startTime: '14:00', endTime: '18:00' },
    { key: 'evening', label: '夜', startTime: '19:00', endTime: '23:00' },
  ],
} as never

it('空いている枠のマスに空いている店舗名を出し、作品の開始時刻で重なる枠は短い理由にする（押すと全文）', async () => {
  await act(async () => root.render(
    <PrivateBookingSlotGrid
      currentMonth={new Date(2030, 0, 1)} onMonthChange={() => {}} isPrevMonthDisabled
      availableDates={['2030-01-20']} slotsByDate={slots} selectedSlots={[]} onSlotToggle={() => {}} maxSelections={6}
      unavailableReasons={{ '2030-01-20-午後': 'この作品の開始時刻 14:00 では前後の公演と重なります' }}
      storeNamesByKey={{ '2030-01-20-夜': ['馬場', '大久保'], '2030-01-20-午後': ['大塚'] }}
      colorScheme="purple"
    />,
  ))
  const names = [...host.querySelectorAll('[data-testid="slot-store-names"]')].map((e) => e.textContent)
  expect(names).toEqual(['馬場・大久保'])
  const afternoon = [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('午後'))!
  expect(afternoon.textContent).toContain('前後に公演')
  expect(afternoon.textContent).not.toContain('この作品の開始時刻')
  await act(async () => afternoon.click())
  expect(host.textContent).toContain('この作品の開始時刻 14:00 では前後の公演と重なります')
})

it('hideSlotLabel のときはマスに「午前・午後・夜」を出さない（時刻は出す）', async () => {
  await act(async () => root.render(
    <PrivateBookingSlotGrid
      currentMonth={new Date(2030, 0, 1)} onMonthChange={() => {}} isPrevMonthDisabled
      availableDates={['2030-01-20']} slotsByDate={slots} selectedSlots={[]} onSlotToggle={() => {}} maxSelections={6}
      unavailableReasons={{}} hideSlotLabel
    />,
  ))
  const text = host.querySelector('[data-testid="slot-grid-body"]')!.textContent!
  expect(text).not.toMatch(/午前|午後|夜/)
  expect(text).toContain('19:00〜23:00')
})

it.each([
  ['受付締切を過ぎています', '締切済み'],
  ['この店舗はこの時間帯の貸切を受け付けていません', '受付時間外'],
  ['この作品を上演できる店舗が希望店舗にありません', '店舗なし'],
  ['他の公演と重なります（空き 0・必要 1）', '他公演あり'],
  ['この作品では選べない時間帯です', '対象外の枠'],
  ['この作品は現在貸切を募集していません', '募集停止中'],
  ['作品の公演期間外です', '公演期間外'],
  ['申し込めるのは今日から 90 日先までです', 'まだ受付前'],
  ['申し込める範囲より先の日付です', 'まだ受付前'],
  ['選択できません', '選べません'],
])('灰色のマスの理由は途中で切れない短い言い方にする（%s → %s、押すと全文）', async (full, short) => {
  await act(async () => root.render(
    <PrivateBookingSlotGrid
      currentMonth={new Date(2030, 0, 1)} onMonthChange={() => {}} isPrevMonthDisabled
      availableDates={['2030-01-20']} slotsByDate={slots} selectedSlots={[]} onSlotToggle={() => {}} maxSelections={6}
      unavailableReasons={{ '2030-01-20-午後': full }}
      colorScheme="purple"
    />,
  ))
  const afternoon = [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('午後'))!
  expect(afternoon.textContent).toBe(`午後${short}`)
  await act(async () => afternoon.click())
  expect(host.textContent).toContain(full)
})
