import { describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
import { availableSlotsForDate, buildCandidateSlotAvailability, emptyPickerMessage } from './candidateSlotAvailability'
import { scenarioStoreHintText, playableStoresForScenario } from './scenarioStoreHint'

describe('buildCandidateSlotAvailability', () => {
  it('DB の結果だけで枠と理由を作る（選べない枠も灰色で出す）', () => {
    const a = buildCandidateSlotAvailability([
      { date: '2026-10-30', time_slot: 'afternoon', available: true, reason: null, start_time: '13:00', end_time: '18:00' },
      { date: '2026-10-30', time_slot: 'evening', available: false, reason: 'conflict', start_time: null, end_time: null },
      { date: '2026-10-31', time_slot: 'evening', available: false, reason: 'no_store_for_scenario', start_time: null, end_time: null },
    ])
    expect(a.slotsByDate['2026-10-30'].map(s => s.label)).toEqual(['午後', '夜'])
    expect(a.unavailableReasons).toEqual({
      '2026-10-30-夜': '他の公演と重なります',
      '2026-10-31-夜': 'この作品を上演できる店舗が希望店舗にありません',
    })
    expect(availableSlotsForDate(a, '2026-10-30')).toEqual([{ key: 'afternoon', label: '午後', startTime: '13:00', endTime: '18:00' }])
  })
})

describe('scenarioStoreHintText', () => {
  const stores = [
    { id: 'office', name: '馬場オフィス', ownership_type: 'office' },
    { id: 'baba', name: '高田馬場店', short_name: '高田馬場' },
    { id: 'tmp1', name: '仮設①', is_temporary: true },
    { id: 'omiya', name: '埼玉大宮店', short_name: '埼玉大宮' },
  ]
  const playable = playableStoresForScenario(stores, ['office', 'baba', 'tmp1'])
  it('オフィスを除いた上演店舗を出す', () => expect(playable.map(s => s.id)).toEqual(['baba', 'tmp1']))
  it('共通が無いときは含めるよう促す', () => {
    expect(scenarioStoreHintText(playable, ['omiya'], stores)).toBe('この作品は 高田馬場・仮設① で上演できます。希望店舗に含めてください。')
  })
  it('一部の希望店舗で上演できないときは、その店舗を示す', () => {
    expect(scenarioStoreHintText(playable, ['baba', 'tmp1', 'omiya'], stores)).toContain('（埼玉大宮では上演できません）')
  })
  it('食い違いが無ければ出さない', () => expect(scenarioStoreHintText(playable, ['baba'], stores)).toBeNull())
})

describe('逆算方式の補足', () => {
  it('conflict の補足を理由に添え、標準からずらした枠に adjusted を付ける', () => {
    const a = buildCandidateSlotAvailability([
      { date: '2026-12-07', time_slot: 'morning', available: false, reason: 'conflict', start_time: null, end_time: null, detail: '空き 1 時間・必要 3 時間 30 分', adjusted: false },
      { date: '2026-12-07', time_slot: 'evening', available: true, reason: null, start_time: '17:30', end_time: '21:00', detail: null, adjusted: true },
    ])
    expect(a.unavailableReasons['2026-12-07-午前']).toBe('他の公演と重なります（空き 1 時間・必要 3 時間 30 分）')
    expect(availableSlotsForDate(a, '2026-12-07')).toEqual([{ key: 'evening', label: '夜', startTime: '17:30', endTime: '21:00', adjusted: true }])
  })
})

describe('作品の開始時刻は絶対（2026-10-15 社長決定）', () => {
  it('start_fixed は detail を理由の全文として出す', () => {
    const a = buildCandidateSlotAvailability([
      { date: '2026-12-26', time_slot: 'afternoon', available: false, reason: 'start_fixed', start_time: null, end_time: null, detail: 'この作品の開始時刻 14:30 では前後の公演と重なります', adjusted: false },
    ])
    expect(a.unavailableReasons['2026-12-26-午後']).toBe('この作品の開始時刻 14:30 では前後の公演と重なります')
    expect(availableSlotsForDate(a, '2026-12-26')).toEqual([])
  })
})

describe('emptyPickerMessage', () => {
  const done = { loading: false, ready: true, error: null }
  it('読み終わって全部の枠が選べない日は「読み込み中」と言わず、別の日を促す（2026-12-20 点検）', () => {
    const a = buildCandidateSlotAvailability([
      { date: '2027-02-07', time_slot: 'afternoon', available: false, reason: 'conflict', start_time: null, end_time: null },
      { date: '2027-02-07', time_slot: 'evening', available: false, reason: 'conflict', start_time: null, end_time: null },
    ])
    const text = emptyPickerMessage(a, '2027-02-07', done)
    expect(text).toBe('この日は選べる時間帯がありません（他の公演と重なります）。別の日を選んでください')
    expect(text).not.toContain('読み込み中')
  })
  it('理由がばらばらなら理由は書かない', () => {
    const a = buildCandidateSlotAvailability([
      { date: '2027-02-07', time_slot: 'afternoon', available: false, reason: 'conflict', start_time: null, end_time: null },
      { date: '2027-02-07', time_slot: 'evening', available: false, reason: 'blocked', start_time: null, end_time: null },
    ])
    expect(emptyPickerMessage(a, '2027-02-07', done)).toBe('この日は選べる時間帯がありません。別の日を選んでください')
  })
  it('枠そのものが無い日は受付していないと出す', () => {
    expect(emptyPickerMessage(buildCandidateSlotAvailability([]), '2027-02-07', done))
      .toBe('この日は希望店舗で貸切を受け付けていません。別の日を選んでください')
  })
  it('読み込み中・失敗・日付なしはそれぞれの文', () => {
    const empty = buildCandidateSlotAvailability([])
    expect(emptyPickerMessage(empty, '2027-02-07', { loading: true, ready: false, error: null })).toBe('空き状況を読み込み中です')
    expect(emptyPickerMessage(empty, '2027-02-07', { loading: false, ready: false, error: 'x' })).toContain('読み込めませんでした')
    expect(emptyPickerMessage(empty, '', done)).toBe('先に日付を選んでください')
  })
})
