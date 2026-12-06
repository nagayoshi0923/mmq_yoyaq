// 作品ページ「貸切リクエスト」の候補日時: 空いている枠だけを日付ごとに並べる（本番の見た目のまま）。
// 空き判定は DB（private_booking_candidate_slot_availability）の結果をそのまま使う。画面では判定しない。
// 仕様の正本: docs/product-spec/貸切受付ルール.md。変更時は同じ PR で更新。
// 2026-12-07 えいきち「今の本番のデザインのまま解決できないのか」: 受付締切を過ぎた枠が並ぶ大きな表をやめ、
// 申し込める枠だけを出す。枠ごとに空いている店舗名も出す。
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import type { PrivateBookingSlot } from '@/lib/computePrivateBookingSlots'
import type { CandidateSlotAvailability } from '@/lib/candidateSlotAvailability'
import { formatJstMonthDay, formatJstWeekday, getJstWeekdayIndex } from '@/utils/jstDate'
import { isJapaneseHoliday } from '@/utils/japaneseHolidays'
import { isWeekendOrHoliday } from '../utils/pricingUtils'

interface StoreOption {
  id: string
  name: string
  short_name?: string
}

type TimeFilter = 'all' | 'day' | 'night'

export interface PrivateSlotListProps {
  stores: StoreOption[]
  selectedStoreIds: string[]
  currentMonth: Date
  onMonthChange: (delta: number) => void
  isPrevMonthDisabled: boolean
  isNextMonthDisabled?: boolean
  availableDates: string[]
  slotAvailability: CandidateSlotAvailability
  /** `${date}-${label}` → その枠が空いている店舗 id（店舗が2つ以上のとき） */
  slotStoreIds?: Record<string, string[]>
  selectedSlots: Array<{ date: string; slot: PrivateBookingSlot }>
  onSlotToggle: (date: string, slot: PrivateBookingSlot) => void
  maxSelections: number
  isTooSoon: (date: string) => boolean
  isCustomHoliday?: (date: string) => boolean
}

export const PrivateSlotList = memo(function PrivateSlotList({
  stores,
  selectedStoreIds,
  currentMonth,
  onMonthChange,
  isPrevMonthDisabled,
  isNextMonthDisabled = false,
  availableDates,
  slotAvailability,
  slotStoreIds = {},
  selectedSlots,
  onSlotToggle,
  maxSelections,
  isTooSoon,
  isCustomHoliday,
}: PrivateSlotListProps) {
  const [weekendOnly, setWeekendOnly] = useState(false)
  const [time, setTime] = useState<TimeFilter>('all')
  const [notice, setNotice] = useState<string | null>(null)

  const order = useMemo(
    () => new Map(selectedSlots.map((s, i) => [`${s.date}-${s.slot.label}`, i + 1])),
    [selectedSlots],
  )

  // 申し込める枠（締切前でない・DB が選べない理由を返していない）だけ。選んである枠は残す
  const rows = useMemo(() => {
    const out: Array<{ date: string; slots: PrivateBookingSlot[] }> = []
    for (const date of [...availableDates].sort()) {
      if (isTooSoon(date)) continue
      if (weekendOnly && !isWeekendOrHoliday(date, isCustomHoliday)) continue
      const slots = (slotAvailability.slotsByDate[date] ?? []).filter((slot) => {
        if (time === 'day' && slot.label === '夜') return false
        if (time === 'night' && slot.label !== '夜') return false
        const key = `${date}-${slot.label}`
        return order.has(key) || (!slotAvailability.unavailableReasons[key] && !!slot.startTime)
      })
      if (slots.length > 0) out.push({ date, slots })
    }
    return out
  }, [availableDates, isTooSoon, weekendOnly, isCustomHoliday, slotAvailability, time, order])

  // 開いた月に空きが無いときは、空きのある月まで自動で送る（最初に開いたときだけ・最大3か月・絞り込み中は送らない）
  const monthKey = `${currentMonth.getFullYear()}-${currentMonth.getMonth()}`
  const autoSkip = useRef({ count: 0, manual: false, lastKey: '' })
  const loaded = availableDates.some((d) => (slotAvailability.slotsByDate[d]?.length ?? 0) > 0)
  const filtered = weekendOnly || time !== 'all'
  useEffect(() => {
    const st = autoSkip.current
    if (st.manual || st.count >= 3 || filtered || isNextMonthDisabled) return
    if (!loaded || rows.length > 0 || st.lastKey === monthKey) return
    st.count += 1
    st.lastKey = monthKey
    onMonthChange(1)
  }, [loaded, rows.length, monthKey, filtered, isNextMonthDisabled, onMonthChange])
  const changeMonth = (delta: number) => {
    autoSkip.current.manual = true
    onMonthChange(delta)
  }

  const nameOf = (id: string) => {
    const s = stores.find((x) => x.id === id)
    return s ? (s.short_name || s.name) : ''
  }
  const storeNames = (date: string, slot: PrivateBookingSlot): string[] => {
    const ids = slotStoreIds[`${date}-${slot.label}`] ?? (selectedStoreIds.length === 1 ? selectedStoreIds : [])
    return selectedStoreIds.filter((id) => ids.includes(id)).map(nameOf).filter(Boolean)
  }

  const toggle = (date: string, slot: PrivateBookingSlot) => {
    const key = `${date}-${slot.label}`
    if (!order.has(key) && order.size >= maxSelections) {
      setNotice(`候補は${maxSelections}件まで選べます`)
      return
    }
    setNotice(null)
    onSlotToggle(date, slot)
  }

  const filterButton = (on: boolean, label: string, onClick: () => void) => (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={on}
      onClick={onClick}
      className={`h-8 px-3 text-xs ${on ? 'border-purple-600 bg-purple-600 text-white hover:bg-purple-700 hover:text-white' : ''}`}
    >
      {label}
    </Button>
  )

  return (
    <div data-testid="private-slot-list">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {filterButton(weekendOnly, '土日祝だけ', () => setWeekendOnly((v) => !v))}
        <span className="mx-0.5 h-5 w-px bg-gray-200" aria-hidden="true" />
        {filterButton(time === 'all', 'すべての時間', () => setTime('all'))}
        {filterButton(time === 'day', '昼', () => setTime('day'))}
        {filterButton(time === 'night', '夜', () => setTime('night'))}
      </div>

      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => changeMonth(-1)}
          disabled={isPrevMonthDisabled}
          className="flex items-center gap-0.5 px-2 py-1.5 text-sm text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" /> 前月
        </button>
        <span className="text-sm font-medium tabular-nums">
          {currentMonth.getFullYear()}年{currentMonth.getMonth() + 1}月
        </span>
        <button
          type="button"
          onClick={() => changeMonth(1)}
          disabled={isNextMonthDisabled}
          className="flex items-center gap-0.5 px-2 py-1.5 text-sm text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          次月 <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <p className="mb-2 text-center text-xs text-muted-foreground">
        {selectedSlots.length === 0
          ? `空いている日時から候補を選んでください（最大${maxSelections}件）`
          : <><span className="font-medium text-purple-700">{selectedSlots.length}件</span>選択中・あと{maxSelections - selectedSlots.length}件選べます</>}
      </p>
      {notice && <p role="status" aria-live="polite" className="mb-2 text-center text-xs font-medium text-amber-700">{notice}</p>}

      {!loaded && availableDates.length > 0 ? (
        <div className="flex items-center justify-center gap-1.5 py-6 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> 読み込み中...
        </div>
      ) : rows.length === 0 ? (
        <Card className="p-4 text-center text-xs text-muted-foreground" data-testid="private-slot-list-empty">
          {filtered
            ? 'この条件で空いている日時はありません。条件を外すか、次月をご覧ください'
            : 'この月に申し込める日時はありません。次月をご覧ください'}
        </Card>
      ) : (
        <div className="space-y-2">
          {rows.map(({ date, slots }) => {
            const dow = getJstWeekdayIndex(date) ?? 0
            const holiday = isJapaneseHoliday(date) || isCustomHoliday?.(date)
            const weekdayColor = holiday || dow === 0 ? 'text-red-500' : dow === 6 ? 'text-blue-500' : 'text-gray-500'
            return (
              <Card key={date} className="flex items-stretch gap-2 border border-gray-200 p-2" data-testid="private-slot-day">
                <div className="flex w-12 flex-shrink-0 flex-col justify-center text-center">
                  <div className="text-base font-semibold leading-tight">{formatJstMonthDay(date)}</div>
                  <div className={`text-xs ${weekdayColor}`}>({formatJstWeekday(date)})</div>
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  {slots.map((slot) => {
                    const key = `${date}-${slot.label}`
                    const n = order.get(key)
                    const names = storeNames(date, slot)
                    return (
                      <div key={slot.label} className="flex items-center gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 text-xs">
                            <span className="font-medium tabular-nums">{slot.startTime}〜{slot.endTime}</span>
                            <span className="text-muted-foreground">{slot.label}</span>
                          </div>
                          {names.length > 0 && (
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {names.map((nm) => (
                                <span key={nm} className="bg-purple-50 px-1.5 py-0.5 text-xs text-purple-700">{nm}</span>
                              ))}
                            </div>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant={n ? 'default' : 'outline'}
                          size="sm"
                          aria-pressed={!!n}
                          aria-label={`${date} ${slot.label}${n ? ` 第${n}希望` : ''}`}
                          onClick={() => toggle(date, slot)}
                          className={`h-8 flex-shrink-0 px-3 text-xs touch-manipulation ${n ? 'bg-purple-600 hover:bg-purple-700' : 'border-purple-300 text-purple-700 hover:bg-purple-50'}`}
                        >
                          {n ? `第${n}希望` : '選択'}
                        </Button>
                      </div>
                    )
                  })}
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
})
