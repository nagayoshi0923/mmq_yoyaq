// 貸切の候補日時の枠表（DB の空き判定の結果をそのまま出す）。
// 仕様の正本: docs/product-spec/貸切受付ルール.md。変更時は同じ PR で更新。
// 見た目の正本（compact）: 候補日の追加・編集の見本（2026-10-11、スマホ全画面）。
//   枠表は内側でスクロールさせない（スクロールは画面・ダイアログ全体の 1 つだけ）。
import { memo, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { isJapaneseHoliday } from '@/utils/japaneseHolidays'
import type { PrivateBookingSlot } from '@/lib/computePrivateBookingSlots'
import { CANDIDATE_SLOT_REASON_TEXT } from '@/lib/candidateSlotAvailability'

const COLUMN_LABELS: ('午前' | '午後' | '夜')[] = ['午前', '午後', '夜']
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']

export interface PrivateBookingSlotGridProps {
  currentMonth: Date
  onMonthChange: (delta: number) => void
  isPrevMonthDisabled: boolean
  isNextMonthDisabled?: boolean
  availableDates: string[]
  slotsByDate: Record<string, PrivateBookingSlot[]>
  selectedSlots: Array<{ date: string; slot: PrivateBookingSlot }>
  onSlotToggle: (date: string, slot: PrivateBookingSlot) => void
  maxSelections: number
  /** `${date}-${label}` → 選べない理由（DB の判定結果）。載っていない枠は選べる。灰色の枠を押すと理由を出す */
  unavailableReasons: Record<string, string>
  /** 保存済み候補は受付停止と区別して表示する。 */
  existingSlotKeys?: ReadonlySet<string>
  isCustomHoliday?: (date: string) => boolean
  colorScheme?: 'red' | 'purple'
  isTooSoon?: (date: string) => boolean
  loading?: boolean
  header?: ReactNode
  emptyMonth?: ReactNode
  /** 月の切り替えと案内の帯を、親のスクロールの上端に貼り付ける（sticky）。ダイアログで使う */
  stickyHeader?: boolean
  /** 月の切り替え・案内の帯・枠表の左右の余白（全幅の帯の中で文字だけ内側に寄せる） */
  insetClassName?: string
  compact?: boolean
  /**
   * 他の公演と重なる枠（理由 conflict）を「満席」と出し、押しても理由を開かない（貸切リクエスト画面。2026-10-22）。
   * 選べない判定は変えない（表示と操作だけ）。他の理由は従来どおり灰色・押すと理由を出す
   */
  conflictAsFull?: boolean
  /** 出す時間帯の列（作品ページで「朝・昼・夜」を絞ったとき）。省略時は 3 列すべて */
  columns?: readonly ('午前' | '午後' | '夜')[]
  /** `${date}-${label}` → その枠が空いている店舗名。空いている枠のマスに小さく出す（作品ページ） */
  storeNamesByKey?: Record<string, string[]>
  /** マスの「午前・午後・夜」の文字を出さない（時刻があるので。作品ページ。2026-12-07 えいきち「時間表記あるし」） */
  hideSlotLabel?: boolean
}

/**
 * マスに出す短い理由。狭いマスでは長い理由が「受付締切を過…」のように途中で切れるので、どの理由も短い言い方にそろえる
 * （押すと上に全文が出る。2026-12-07 えいきち「これってずらせばいけるの？」→ 前後に公演。スマホ幅 360px のマスに入る 5 文字以内にそろえ、入らなくても 2 行まで出す）
 * 先頭一致で選ぶ（「他の公演と重なります（空き X・必要 Y）」のような補足付きや、DB の detail の全文も拾う）
 */
const SHORT_REASONS: readonly (readonly [prefix: string, short: string])[] = [
  ['この作品の開始時刻', '前後に公演'],
  ['受付締切を過ぎ', '締切済み'],
  ['この店舗はこの時間帯', '受付時間外'],
  ['この作品を上演できる店舗', '店舗なし'],
  ['他の公演と重な', '他公演あり'],
  ['この作品では選べない時間帯', '対象外の枠'],
  ['この作品は現在貸切を募集していません', '募集停止中'],
  ['作品の公演期間外', '公演期間外'],
  ['追加済み', '追加済み'],
  ['申し込めるのは今日から', 'まだ受付前'],
  ['申し込める範囲より先', 'まだ受付前'],
  ['受付停止中', '受付停止中'],
  ['選択できません', '選べません'],
]

function shortReason(reason: string): string {
  return SHORT_REASONS.find(([prefix]) => reason.startsWith(prefix))?.[1] ?? reason
}

/** 満席と出す理由か（DB の conflict の文面。「（空き X・必要 Y）」の補足付きも含む） */
function isConflictReason(reason: string | undefined): boolean {
  return !!reason && reason.startsWith(CANDIDATE_SLOT_REASON_TEXT.conflict)
}

export const PrivateBookingSlotGrid = memo(function PrivateBookingSlotGrid({
  currentMonth,
  onMonthChange,
  isPrevMonthDisabled,
  isNextMonthDisabled = false,
  availableDates,
  slotsByDate,
  selectedSlots,
  onSlotToggle,
  maxSelections,
  unavailableReasons,
  existingSlotKeys,
  isCustomHoliday,
  colorScheme = 'red',
  isTooSoon,
  loading = false,
  header,
  emptyMonth,
  stickyHeader = false,
  insetClassName = '',
  compact = false,
  conflictAsFull = false,
  columns = COLUMN_LABELS,
  storeNamesByKey,
  hideSlotLabel = false,
}: PrivateBookingSlotGridProps) {
  const [notice, setNotice] = useState<string | null>(null)
  const selectedCount = selectedSlots.length
  const remainingSelections = maxSelections - selectedCount

  const isSlotSelected = (date: string, slot: PrivateBookingSlot): boolean =>
    selectedSlots.some(s => s.date === date && s.slot.label === slot.label)

  const purple = colorScheme === 'purple'
  const selectedBg = purple ? 'border-purple-600 bg-purple-600 text-white' : 'bg-[#E60012] text-white border-[#E60012]'
  const hoverBg = purple ? 'border-gray-300 bg-white hover:border-purple-300 hover:bg-purple-50' : 'border-gray-200 hover:border-red-300 hover:bg-red-50'
  const accentColor = purple ? 'text-purple-700' : 'text-red-600'

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-1.5 py-6 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        読み込み中...
      </div>
    )
  }

  const monthNav = (
    <div className={`flex items-center justify-between ${compact ? `border-b border-border py-1.5 ${insetClassName}` : 'mb-2'}`}>
      <button
        type="button"
        onClick={() => onMonthChange(-1)}
        disabled={isPrevMonthDisabled}
        className={`flex items-center gap-0.5 px-2 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${purple && compact ? 'text-purple-700 hover:text-purple-900' : 'text-muted-foreground hover:text-foreground'}`}
      >
        <ChevronLeft className="h-4 w-4" /> 前月
      </button>
      <span className={`${compact ? 'text-base font-bold' : 'text-sm font-medium'} tabular-nums`}>
        {currentMonth.getFullYear()}年{currentMonth.getMonth() + 1}月
      </span>
      <button
        type="button"
        onClick={() => onMonthChange(1)}
        disabled={isNextMonthDisabled}
        className={`flex items-center gap-0.5 px-2 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${purple && compact ? 'text-purple-700 hover:text-purple-900' : 'text-muted-foreground hover:text-foreground'}`}
      >
        次月 <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  )

  const noticeLine = notice && (
    <p role="status" aria-live="polite" className={`text-xs font-medium text-amber-700 ${compact ? 'pt-0.5' : 'mb-2 text-center'}`}>
      {notice}
    </p>
  )

  // compact: 案内の帯（押して選ぶ・灰色は選べない・追加済み）と件数を 1 か所に
  const guideBand = compact ? (
    <div className={`border-b border-purple-100 bg-purple-50 py-1.5 text-xs leading-snug text-purple-800 ${insetClassName}`} data-testid="slot-grid-guide">
      <div className="flex items-start justify-between gap-2">
        <span>
          押して選ぶ（最大 {maxSelections} 件）。灰色は選べない枠、押すと理由が出ます
        </span>
        {selectedCount > 0 && (
          <span className={`shrink-0 font-bold ${remainingSelections > 0 ? accentColor : 'text-orange-600'}`}>{selectedCount}件選択中</span>
        )}
      </div>
      {noticeLine}
    </div>
  ) : (
    <>
      <div className="mb-2 text-center text-xs text-muted-foreground">
        {selectedCount === 0 ? (
          <span>候補日時を選択してください（最大{maxSelections}件）</span>
        ) : remainingSelections > 0 ? (
          <span>
            <span className={`font-medium ${accentColor}`}>{selectedCount}件</span>選択中
            <span className="mx-1">·</span>
            あと<span className="font-medium">{remainingSelections}件</span>選択可能
          </span>
        ) : (
          <span className="font-medium text-orange-600">選択上限に達しました（{maxSelections}件）</span>
        )}
      </div>
      {noticeLine}
    </>
  )

  return (
    <div>
      {header}

      <div className={stickyHeader ? 'sticky below-site-header z-10 bg-background' : ''} data-testid="slot-grid-header">
        {monthNav}
        {guideBand}
      </div>

      {/* 縦は内側でスクロールさせない。狭い画面で横にはみ出すときだけ横スクロールし、日付の列は固定 */}
      <div className={`overflow-x-auto ${compact ? `py-1.5 ${insetClassName}` : 'border p-2'}`} data-testid="slot-grid-body">
        {availableDates.length === 0 ? (
          emptyMonth ?? (
            <div className="space-y-2 px-2 py-6 text-center text-xs text-muted-foreground">
              <p>今月に選択可能な日がありません。</p>
            </div>
          )
        ) : (
          <div className={compact ? 'min-w-72 space-y-1.5' : ''}>
            {compact && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <div className="sticky left-0 z-[1] w-11 shrink-0 bg-background">日付</div>
                {columns.map(label => (
                  <div key={label} className="flex-1 text-center">{label}</div>
                ))}
              </div>
            )}

            {availableDates.map(date => {
              const dateObj = new Date(date + 'T00:00:00+09:00')
              const month = dateObj.getMonth() + 1
              const day = dateObj.getDate()
              const dayOfWeek = dateObj.getDay()
              const isHoliday = isJapaneseHoliday(date) || isCustomHoliday?.(date)
              const weekdayColor =
                isHoliday || dayOfWeek === 0 ? 'text-red-600' : dayOfWeek === 6 ? 'text-blue-600' : 'text-muted-foreground'

              const tooSoon = isTooSoon?.(date) ?? false
              const daySlots = slotsByDate[date] || []

              return (
                <div
                  key={date}
                  className={compact
                    ? `flex items-stretch gap-1.5 ${tooSoon ? 'opacity-50' : ''}`
                    : `flex items-stretch gap-1.5 border-b border-gray-100 py-1.5 last:border-b-0 ${tooSoon ? 'opacity-50' : ''}`}
                >
                  <div className={`sticky left-0 z-[1] flex shrink-0 flex-col justify-center bg-background leading-tight ${compact ? 'w-11 text-left' : 'w-10 text-center'}`}>
                    <div className="text-sm font-bold tabular-nums">{month}/{day}</div>
                    <div className={`text-xs ${weekdayColor}`}>({WEEKDAYS[dayOfWeek]})</div>
                  </div>

                  {columns.map(label => {
                    const slot = daySlots.find(s => s.label === label)
                    if (!slot) {
                      return (
                        <div
                          key={label}
                          className={`flex min-w-16 flex-1 cursor-not-allowed flex-col items-center justify-center border border-gray-200 bg-gray-50 px-1 text-center leading-tight text-muted-foreground ${compact ? 'min-h-14 rounded-lg' : 'min-h-12 rounded-sm'}`}
                        >
                          {!hideSlotLabel && <div className="text-xs">{label}</div>}
                          <div className="text-xs">–</div>
                        </div>
                      )
                    }
                    return renderSlotCell(slot, date, tooSoon)
                  })}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )

  function renderSlotCell(slot: PrivateBookingSlot, date: string, tooSoon: boolean) {
    const key = `${date}-${slot.label}`
    const isExisting = existingSlotKeys?.has(key) ?? false
    const reason = unavailableReasons[key]
    const isAvailable = !isExisting && !tooSoon && !reason && !!slot.startTime
    const isSelected = isSlotSelected(date, slot)
    const canSelect = isAvailable && (isSelected || selectedCount < maxSelections)
    // 他の公演と重なる枠は「満席」。押せない（理由も開かない）。締切前の日は締切の理由を優先
    const isFull = conflictAsFull && !isExisting && !tooSoon && isConflictReason(reason)
    // 選べない枠は灰色のまま押せる（理由を出すだけ）
    const explain = !isExisting && !isAvailable && !isFull ? (reason ?? (tooSoon ? '受付締切を過ぎています' : '選択できません')) : null
    // 前後の公演から逆算して標準からずらした時刻は「に調整」と添える
    const adjusted = !isExisting && isAvailable && slot.adjusted === true
    // 空いている枠だけ、空いている店舗名を出す
    const storeNames = isAvailable ? storeNamesByKey?.[key] : undefined
    const timeText = slot.startTime ? `${slot.startTime}〜${slot.endTime}` : '—'
    // 2 行目: 追加済み／選べない理由（1 行）／時刻（調整したときは「に調整」）
    // 時刻の途中では折り返さない（折り返すなら「に調整」の前で）
    const subText = isExisting ? '追加済み' : isFull ? '満席' : explain ? shortReason(explain) : (
      <>
        <span className="whitespace-nowrap">{timeText}</span>
        {adjusted && <> <span className="whitespace-nowrap">に調整</span></>}
      </>
    )
    const handleClick = () => {
      if (explain) {
        setNotice(`${date.slice(5).replace('-', '/')} ${slot.label}: ${explain}`)
        return
      }
      if (canSelect) {
        setNotice(null)
        onSlotToggle(date, slot)
      }
    }
    const stateClass = isExisting
      ? 'cursor-not-allowed border-purple-200 bg-purple-50 text-purple-800'
      : isFull
      ? 'cursor-not-allowed border-gray-200 bg-gray-50 text-muted-foreground'
      : !isAvailable
      ? 'cursor-help border-gray-200 bg-gray-50 text-muted-foreground'
      : isSelected
      ? `${selectedBg} font-bold`
      : canSelect
      ? hoverBg
      : 'cursor-not-allowed border-gray-100 bg-gray-50 opacity-50'
    // 「午前・午後・夜」を出さないときは、選べる枠の時刻をはっきり出す
    const subColor = isSelected ? (hideSlotLabel ? 'font-bold' : 'font-normal') : isExisting ? '' : adjusted ? 'text-amber-700' : hideSlotLabel && isAvailable ? 'text-foreground font-medium' : 'text-muted-foreground'
    const ariaLabel = `${date} ${slot.label}${isExisting ? ' 追加済み' : isFull ? ' 満席' : explain ? ` 選択不可（${explain}）` : adjusted ? ` ${timeText} に調整` : ''}`

    return (
      <button
        key={slot.label}
        type="button"
        className={`flex min-w-16 flex-1 flex-col items-center justify-center border px-1 text-center leading-tight transition-colors ${compact ? 'min-h-14 rounded-lg' : 'min-h-12 rounded-sm'} ${stateClass}`}
        aria-label={ariaLabel}
        aria-disabled={!canSelect}
        disabled={isExisting || isFull || (!explain && !canSelect)}
        onClick={handleClick}
      >
        {!hideSlotLabel && <span className="text-xs">{slot.label}</span>}
        <span className={`mt-0.5 text-xs ${explain ? 'line-clamp-2' : ''} ${subColor}`}>{subText}</span>
        {storeNames && storeNames.length > 0 && (
          <span className={`mt-0.5 text-2xs ${isSelected ? 'font-normal' : purple ? 'text-purple-700' : 'text-red-600'}`} data-testid="slot-store-names">
            {storeNames.join('・')}
          </span>
        )}
      </button>
    )
  }
})
