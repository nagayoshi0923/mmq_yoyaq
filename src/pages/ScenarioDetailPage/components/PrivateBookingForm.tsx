// 貸切の候補日時の選択（空き判定は DB の private_booking_candidate_slot_availability 系）。
// 仕様の正本: docs/product-spec/貸切受付ルール.md。変更時は同じ PR で更新。
import { memo, useEffect, useMemo, useCallback, useState } from 'react'
import type { TimeSlot } from '../utils/types'
import { StoreSelector } from './StoreSelector'
import { PrivateBookingSlotGrid } from '@/components/private-booking/PrivateBookingSlotGrid'
import type { PrivateBookingSlot } from '@/lib/computePrivateBookingSlots'
import type { CandidateSlotAvailability } from '@/lib/candidateSlotAvailability'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { PrivateBookingHorizonNotice } from '@/components/private-booking/PrivateBookingHorizonNotice'
import type { PrivateBookingHorizonState } from '@/lib/privateBookingHorizon'
import { isWeekendOrHoliday } from '../utils/pricingUtils'
import { addJstDays } from '@/utils/jstDate'
import { ChipButton } from '@/components/public-top/ChipButton'

/** 貸切まわりの色は紫で固定（src/lib/themePresets.ts の注記） */
const PRIVATE_CHIP_COLOR = '#7c3aed'

interface Store {
  id: string
  name: string
  short_name: string
  region?: string
}

/** 時間帯の切り替え（2026-12-07 えいきち「土日や時間帯が選べるようにしたい 朝、昼、夜」） */
const TIME_FILTERS: Array<{ label: '午前' | '午後' | '夜'; text: string }> = [
  { label: '午前', text: '朝' },
  { label: '午後', text: '昼' },
  { label: '夜', text: '夜' },
]

const LABEL_TO_KEY: Record<string, PrivateBookingSlot['key']> = {
  '午前': 'morning',
  '午後': 'afternoon',
  '夜': 'evening',
}

function timeSlotToPrivateBookingSlot(slot: TimeSlot): PrivateBookingSlot {
  return {
    key: LABEL_TO_KEY[slot.label] || 'morning',
    label: slot.label as PrivateBookingSlot['label'],
    startTime: slot.startTime,
    endTime: slot.endTime,
  }
}

interface PrivateBookingFormProps {
  stores: Store[]
  selectedStoreIds: string[]
  onStoreIdsChange: (storeIds: string[]) => void
  currentMonth: Date
  onMonthChange: (delta: number) => void
  availableDates: string[]
  /** DB の空き判定（private_booking_candidate_slot_availability）の結果。画面では計算しない */
  slotAvailability: CandidateSlotAvailability
  selectedSlots: Array<{ date: string; slot: TimeSlot }>
  onTimeSlotToggle: (date: string, slot: TimeSlot) => void
  maxSelections: number
  isCustomHoliday?: (date: string) => boolean
  isNextMonthDisabled?: boolean
  loading?: boolean
  /** 予約受付締切（公演日の何日前まで申込可能か）。設定 > 予約設定の値 */
  deadlineDays?: number
  /** 空き状況を読めなかったときの文面（通信失敗など）。「空きなし」と区別して赤い案内と再読み込みを出す */
  availabilityError?: string | null
  onRetryAvailability?: () => void
  /** 受付範囲。days が null（読み込み中・読めなかった）の間は日付・枠を出さず、確認中・再試行を出す（Codex 点検 不具合 5） */
  horizon?: PrivateBookingHorizonState
  /** `${date}-${label}` → その枠が空いている店舗 id（店舗が2つ以上のとき）。表のマスに店舗名を出す */
  slotStoreIds?: Record<string, string[]>
  /**
   * 何日分ずつ出すか（組織トップの「貸切で遊ぶ」で 14。えいきち 2026-12-09）。
   * 指定すると受付締切を過ぎた日は出さず、申し込める最初の日から N 日分だけ出し、「次の2週間を見る」で広げる。未指定なら月の全日
   */
  windowDays?: number
  /**
   * 希望店舗の見せ方。'select'（既定・作品ページ）は一覧を開く形＋バッジ。
   * 'pills' は店舗を全部四角いチップで並べる（組織トップの「貸切で遊ぶ」。公演に参加するタブの店舗と同じ形。えいきち 2026-12-09）
   */
  storeDisplay?: 'select' | 'pills'
}

export const PrivateBookingForm = memo(function PrivateBookingForm({
  stores,
  selectedStoreIds,
  onStoreIdsChange,
  currentMonth,
  onMonthChange,
  availableDates,
  slotAvailability,
  selectedSlots,
  onTimeSlotToggle,
  maxSelections,
  isCustomHoliday,
  isNextMonthDisabled = false,
  loading = false,
  deadlineDays = 14,
  availabilityError = null,
  onRetryAvailability,
  horizon,
  slotStoreIds,
  windowDays,
  storeDisplay = 'select',
}: PrivateBookingFormProps) {
  const [weekendOnly, setWeekendOnly] = useState(false)
  const [times, setTimes] = useState<Array<'午前' | '午後' | '夜'>>(['午前', '午後', '夜'])
  // 絞り込みで表から消えた候補は選択からも外す（見えないまま候補に残り、違う日時で申し込む事故を防ぐ。えいきち 2027-01-03）
  const dropHiddenSelections = (nextWeekendOnly: boolean, nextTimes: Array<'午前' | '午後' | '夜'>) => {
    for (const s of selectedSlots) {
      const hiddenByDay = nextWeekendOnly && !isWeekendOrHoliday(s.date, isCustomHoliday)
      const hiddenByTime = !nextTimes.includes(s.slot.label as '午前' | '午後' | '夜')
      if (hiddenByDay || hiddenByTime) onTimeSlotToggle(s.date, s.slot)
    }
  }
  const toggleWeekendOnly = () => {
    const next = !weekendOnly
    setWeekendOnly(next)
    dropHiddenSelections(next, times)
  }
  const toggleTime = (label: '午前' | '午後' | '夜') => {
    let next: Array<'午前' | '午後' | '夜'>
    if (times.includes(label)) next = times.length === 1 ? times : times.filter((t) => t !== label) // 全部は外さない
    else next = TIME_FILTERS.map((t) => t.label).filter((t) => t === label || times.includes(t))
    setTimes(next)
    dropHiddenSelections(weekendOnly, next)
  }
  const shownDates = useMemo(
    () => (weekendOnly ? availableDates.filter((d) => isWeekendOrHoliday(d, isCustomHoliday)) : availableDates),
    [availableDates, weekendOnly, isCustomHoliday],
  )

  // 何日分ずつ出すとき: 月が変わったら最初の N 日に戻す
  const [windowCount, setWindowCount] = useState(1)
  const monthKey = `${currentMonth.getFullYear()}-${currentMonth.getMonth()}`
  useEffect(() => { setWindowCount(1) }, [monthKey])

  // 枠ごとの空いている店舗名（選んでいる店舗の並び順。略称があれば略称）
  const storeNamesByKey = useMemo(() => {
    if (!slotStoreIds) return undefined
    const nameOf = new Map(stores.map((s) => [s.id, s.short_name || s.name]))
    const out: Record<string, string[]> = {}
    for (const [key, ids] of Object.entries(slotStoreIds)) {
      out[key] = selectedStoreIds.filter((id) => ids.includes(id)).map((id) => nameOf.get(id) ?? '').filter(Boolean)
    }
    return out
  }, [slotStoreIds, stores, selectedStoreIds])

  const gridSelectedSlots = useMemo(() =>
    selectedSlots.map(s => ({
      date: s.date,
      slot: timeSlotToPrivateBookingSlot(s.slot),
    })),
    [selectedSlots]
  )

  const handleSlotToggle = useCallback((date: string, slot: PrivateBookingSlot) => {
    onTimeSlotToggle(date, { label: slot.label, startTime: slot.startTime, endTime: slot.endTime })
  }, [onTimeSlotToggle])

  const isPrevMonthDisabled = currentMonth.getMonth() === new Date().getMonth()
    && currentMonth.getFullYear() === new Date().getFullYear()

  const isTooSoon = useCallback((date: string) => {
    const dateObj = new Date(date + 'T00:00:00+09:00')
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const deadline = new Date(today)
    deadline.setDate(today.getDate() + deadlineDays)
    return dateObj < deadline
  }, [deadlineDays])

  const { gridDates, hasMoreInMonth } = useMemo(() => {
    if (!windowDays) return { gridDates: shownDates, hasMoreInMonth: false }
    const open = shownDates.filter((d) => !isTooSoon(d))
    if (open.length === 0) return { gridDates: open, hasMoreInMonth: false }
    const until = addJstDays(open[0], windowDays * windowCount - 1)
    const inWindow = open.filter((d) => d <= until)
    return { gridDates: inWindow, hasMoreInMonth: inWindow.length < open.length }
  }, [windowDays, windowCount, shownDates, isTooSoon])

  // Auto-select when only one store
  useEffect(() => {
    if (stores.length === 1 && selectedStoreIds.length === 0) {
      onStoreIdsChange([stores[0].id])
    }
  }, [stores, selectedStoreIds.length, onStoreIdsChange])

  return (
    <div>
      {storeDisplay === 'pills' ? (
        <div>
          <h3 className="ts-label">希望店舗を選択</h3>
          <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="希望店舗" data-testid="private-store-pills">
            {stores.length > 1 && (
              <ChipButton
                selected={stores.every((st) => selectedStoreIds.includes(st.id))}
                primaryColor={PRIVATE_CHIP_COLOR} selectedStyle="fill"
                onClick={() => onStoreIdsChange(stores.map((st) => st.id))}
              >
                すべて
              </ChipButton>
            )}
            {stores.map((st) => {
              const on = selectedStoreIds.includes(st.id)
              return (
                <ChipButton
                  key={st.id}
                  selected={on}
                  primaryColor={PRIVATE_CHIP_COLOR} selectedStyle="fill"
                  onClick={() => onStoreIdsChange(on ? selectedStoreIds.filter((id) => id !== st.id) : [...selectedStoreIds, st.id])}
                >
                  {st.name}
                </ChipButton>
              )
            })}
          </div>
          {selectedStoreIds.length === 0 && <p className="mt-1 text-xs text-muted-foreground">店舗を1つ以上選ぶと、空いている日時が出ます。</p>}
        </div>
      ) : (
        <StoreSelector
          stores={stores}
          selectedStoreIds={selectedStoreIds}
          onStoreIdsChange={onStoreIdsChange}
          label="希望店舗を選択"
          placeholder="店舗を選択してください"
          selectedDisplay="badges"
        />
      )}

      <h3 className="ts-label mt-4">希望日程を選択</h3>
      {deadlineDays > 0 && (
        <p className="text-xs text-muted-foreground mb-1">
          貸切リクエストは公演日の{deadlineDays}日前まで受け付けています（薄く表示された日・灰色の枠・満席の枠は選べません。満席以外の灰色の枠を押すと理由を表示します）
        </p>
      )}

      <div className="mb-2 mt-1 flex flex-wrap items-center gap-1.5" role="group" aria-label="日にちと時間帯で絞る" data-testid="private-booking-filters">
        <ChipButton selected={weekendOnly} primaryColor={PRIVATE_CHIP_COLOR} selectedStyle="fill" onClick={toggleWeekendOnly}>
          土日祝だけ
        </ChipButton>
        <span className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />
        {TIME_FILTERS.map(({ label, text }) => {
          const on = times.includes(label)
          return (
            <ChipButton key={label} selected={on} primaryColor={PRIVATE_CHIP_COLOR} selectedStyle="fill" onClick={() => toggleTime(label)}>
              {text}
            </ChipButton>
          )
        })}
      </div>

      {horizon && horizon.days === null ? (
        <PrivateBookingHorizonNotice horizon={horizon} className="mt-2" />
      ) : availabilityError ? (
        // 読めなかったときは日付・枠を出さない（空きが無いように見えるため）。予約確認の取消規定（#1084）と同じ形
        <Card className="border-2 border-red-300 bg-red-50" data-testid="private-booking-availability-error">
          <CardContent className="p-3 space-y-2">
            <div className="flex items-start gap-2 text-red-800" role="alert">
              <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-sm font-bold">空き状況を読み込めませんでした。通信を確認して再読み込みしてください</p>
            </div>
            {onRetryAvailability && (
              <Button
                type="button"
                variant="outline"
                className="w-full min-h-11"
                onClick={onRetryAvailability}
                disabled={loading}
                data-testid="private-booking-availability-retry"
              >
                <RefreshCw className={`w-4 h-4 mr-2${loading ? ' animate-spin' : ''}`} aria-hidden="true" />
                {loading ? '読み込み中…' : '空き状況を再読み込み'}
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
      <PrivateBookingSlotGrid
        currentMonth={currentMonth}
        onMonthChange={onMonthChange}
        isPrevMonthDisabled={isPrevMonthDisabled}
        isNextMonthDisabled={isNextMonthDisabled}
        availableDates={gridDates}
        columns={times}
        storeNamesByKey={storeNamesByKey}
        hideSlotLabel
        slotsByDate={slotAvailability.slotsByDate}
        selectedSlots={gridSelectedSlots}
        onSlotToggle={handleSlotToggle}
        maxSelections={maxSelections}
        unavailableReasons={slotAvailability.unavailableReasons}
        isCustomHoliday={isCustomHoliday}
        colorScheme="purple"
        conflictAsFull
        isTooSoon={isTooSoon}
        loading={loading}
      />
      )}
      {windowDays && hasMoreInMonth && !availabilityError && !(horizon && horizon.days === null) && (
        <Button
          type="button"
          variant="outline"
          className="mt-2 w-full border-purple-300 text-purple-700 hover:bg-purple-50"
          onClick={() => setWindowCount((n) => n + 1)}
          data-testid="private-booking-next-window"
        >
          次の2週間を見る
        </Button>
      )}
    </div>
  )
})
