// スケジュールテーブルの本体（汎用化版）

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TimeSlotCell } from '@/components/schedule/TimeSlotCell'
import { MemoCell } from '@/components/schedule/MemoCell'
import { getJapaneseHoliday } from '@/utils/japaneseHolidays'
import type { ScheduleEvent } from '@/types/schedule'
import type { Staff, TemporaryVenue } from '@/types'
import { memo, useCallback, useMemo, useRef } from 'react'
import { useIsNarrowScreen, useScheduleDayWindow } from '@/components/schedule/useScheduleDayWindow'

interface MonthDay {
  date: string
  dayOfWeek: string
  day: number
  displayDate: string
}

// シフト未登録セル用の共有空配列（毎レンダー新規の `[]` を渡すと TimeSlotCell の
// React.memo が無効化されるため、参照を固定する）
const EMPTY_STAFF_LIST: Array<Staff & { timeSlot: string }> = []
const EMPTY_TEMP_VENUES: TemporaryVenue[] = []

// Propsをグループ化
export interface ScheduleTableViewConfig {
  currentDate: Date
  monthDays: MonthDay[]
  stores: Array<{ id: string; name: string; short_name: string; is_temporary?: boolean }>
  temporaryVenues?: TemporaryVenue[]
  getVenueNameForDate?: (venueId: string, date: string) => string  // 日付ごとの臨時会場名を取得
}

export interface ScheduleTableDataProvider {
  getEventsForSlot: (date: string, venue: string, timeSlot: 'morning' | 'afternoon' | 'evening') => ScheduleEvent[]
  shiftData: Record<string, Array<Staff & { timeSlot: string }>>
  getMemo: (date: string, venue: string) => string
  onSaveMemo: (date: string, venue: string, memo: string) => Promise<void>
  /** 同日同店舗で前後の公演と間隔が 60 分未満の公演 ID。セル左ボーダー赤警告に使う */
  intervalWarningEventIds?: Set<string>
  /** 公演店舗または同一キットグループにキットが無い公演 ID。セル警告に使う */
  kitWarningEventIds?: Set<string>
}

export interface ScheduleTableEventHandlers {
  onAddPerformance: (date: string, venue: string, timeSlot: 'morning' | 'afternoon' | 'evening') => void
  onEditPerformance: (event: ScheduleEvent) => void
  onDeletePerformance: (event: ScheduleEvent) => void
  onCancelConfirm: (event: ScheduleEvent) => void
  onUncancel: (event: ScheduleEvent) => void
  onToggleTentative: (event: ScheduleEvent) => Promise<void>
  onToggleReservation: (event: ScheduleEvent) => void
  onDrop: (event: ScheduleEvent, date: string, venue: string, timeSlot: 'morning' | 'afternoon' | 'evening') => void
  onContextMenuCell: (date: string, venue: string, timeSlot: 'morning' | 'afternoon' | 'evening', x: number, y: number) => void
  onContextMenuEvent: (event: ScheduleEvent, x: number, y: number) => void
  onContextMenuDate?: (date: string, x: number, y: number) => void
}

export interface ScheduleTableDisplayConfig {
  categoryConfig: Record<string, { label: string; badgeColor: string; cardColor: string }>
  getReservationBadgeClass: (current: number, max: number) => string
}

// モーダル関連の型定義
export interface ScheduleTableModals {
  performanceModal: {
    isOpen: boolean
    onClose: () => void
    onSave: (eventData: any) => Promise<boolean>
    mode: 'add' | 'edit'
    event: ScheduleEvent | null
    initialData?: { date: string; venue: string; time_slot: string; suggestedStartTime?: string }
    stores: any[]
    scenarios: any[]
    staff: Staff[]
    availableStaffByScenario?: Record<string, Staff[]>
    allAvailableStaff?: Staff[]
    onParticipantChange?: (eventId: string, newCount: number) => void
    onDeleteEvent?: (event: ScheduleEvent) => Promise<void>
  }
  performance: {
    handleOpenPerformanceModal: any
  }
  conflictWarning: {
    isOpen: boolean
    onClose: () => void
    onContinue: () => void
    conflictInfo: any
  }
  scheduleDialogs: {
    isDeleteDialogOpen: boolean
    onCloseDeleteDialog: () => void
    onConfirmDelete: () => void
    isRestoreDialogOpen?: boolean
    onCloseRestoreDialog?: () => void
    onConfirmRestore?: () => void
    // F-1: 有効予約のある公演削除時の予約キャンセル確認ダイアログ
    deleteCancelPrompt?: { variant?: 'delete' | 'cancel'; count: number; customers: string[]; defaultReason: string } | null
    onResolveDeleteCancelPrompt?: (decision: { sendMail: boolean; reason: string } | null) => void
    // 中止も同型の2ステップ確認ダイアログを使用
    cancelEventPrompt?: { variant?: 'delete' | 'cancel'; count: number; customers: string[]; defaultReason: string } | null
    onResolveCancelEventPrompt?: (decision: { sendMail: boolean; reason: string } | null) => void
  }
  moveOrCopyDialog: {
    isOpen: boolean
    onClose: () => void
    onMove: any
    onCopy: any
    selectedEvent: ScheduleEvent | null
    stores: any[]
  }
  moveCopyConfirm: {
    prompt: { title: string; message: string; confirmLabel: string; variant: 'destructive' | 'default' } | null
    onResolve: (ok: boolean) => void
  }
  pasteConfirm: {
    prompt: { title: string; message: string; confirmLabel: string; variant: 'destructive' | 'default' } | null
    onResolve: (ok: boolean) => void
  }
  contextMenu: {
    contextMenu: any
    setContextMenu: (menu: any) => void
    clipboardEvent: ScheduleEvent | null
    handleCopyToClipboard: (event: ScheduleEvent) => void
    handlePasteFromClipboard: any
    // セルに既存の公演があるかチェック（右クリックメニューの「公演を追加」グレーアウト用）
    hasExistingEvent?: (date: string, venue: string, timeSlot: 'morning' | 'afternoon' | 'evening') => boolean
  }
}

export interface ScheduleTableProps {
  viewConfig: ScheduleTableViewConfig
  dataProvider: ScheduleTableDataProvider
  eventHandlers: ScheduleTableEventHandlers
  displayConfig: ScheduleTableDisplayConfig
  modals?: ScheduleTableModals  // オプション: モーダル関連の情報
  fetchSchedule?: () => void  // オプション: スケジュール再取得関数
  events?: ScheduleEvent[]  // オプション: イベント一覧
  hideHeader?: boolean  // テーブルヘッダーを非表示（外部でヘッダーを表示する場合）
  // 募集中止状態チェック関数
  isSlotBlocked?: (date: string, storeId: string, timeSlot: 'morning' | 'afternoon' | 'evening') => boolean
  // カスタム休日判定関数
  isCustomHoliday?: (date: string) => boolean
  // 店舗の募集停止期間の表示ラベル（公演募集停止 / 貸切募集停止 / 募集停止）
  getRecruitmentPauseLabel?: (date: string, storeId: string) => string | null
}


interface ScheduleDayRowsProps {
  day: MonthDay
  stores: ScheduleTableViewConfig['stores']
  tempVenues: TemporaryVenue[]
  viewConfig: ScheduleTableViewConfig
  dataProvider: ScheduleTableDataProvider
  eventHandlers: ScheduleTableEventHandlers
  displayConfig: ScheduleTableDisplayConfig
  isSlotBlocked?: ScheduleTableProps['isSlotBlocked']
  isCustomHoliday?: ScheduleTableProps['isCustomHoliday']
  getRecruitmentPauseLabel?: ScheduleTableProps['getRecruitmentPauseLabel']
}

// 1日分の行（店舗ごと）。日ごとに分けてメモ化し、スマホ幅で日を描き足すときに
// ほかの日まで描き直さないようにする。
const ScheduleDayRows = memo(function ScheduleDayRows({
  day,
  stores,
  tempVenues,
  viewConfig,
  dataProvider,
  eventHandlers,
  displayConfig,
  isSlotBlocked,
  isCustomHoliday,
  getRecruitmentPauseLabel,
}: ScheduleDayRowsProps) {
  const { getVenueNameForDate } = viewConfig
  const { getEventsForSlot, shiftData, getMemo, onSaveMemo, intervalWarningEventIds, kitWarningEventIds } = dataProvider
  const {
    onAddPerformance,
    onEditPerformance,
    onDeletePerformance,
    onCancelConfirm,
    onUncancel,
    onToggleReservation,
    onDrop,
    onContextMenuCell,
    onContextMenuEvent,
    onContextMenuDate
  } = eventHandlers
  const { categoryConfig, getReservationBadgeClass } = displayConfig
  const allVenues = [...stores, ...tempVenues]
  const venueCount = allVenues.length

  return (
    <>
      {allVenues.map((venue, venueIndex) => {
      const isTemporary = venue.is_temporary === true
      const isFirstVenueOfDay = venueIndex === 0

      return (
        <TableRow
          key={`${day.date}-${venue.id}`}
          className={`min-h-[80px] group bg-background hover:bg-muted/5 ${isFirstVenueOfDay ? 'border-t-[3px] border-t-slate-400' : ''}`}
          data-date={day.date}
          data-day-first={isFirstVenueOfDay ? '' : undefined}
          // stickyツールバーに隠れないように余白を確保
          style={{ scrollMarginTop: '140px' }}
        >
          {/* 日付・曜日セル - 最初の会場行のみ表示、rowSpanで結合 */}
          {isFirstVenueOfDay && (() => {
            const holiday = getJapaneseHoliday(day.date)
            const customHoliday = isCustomHoliday?.(day.date)
            const isHolidayOrSunday = holiday || customHoliday || day.dayOfWeek === '日'
            const textColor = isHolidayOrSunday ? 'text-red-600' : day.dayOfWeek === '土' ? 'text-blue-600' : ''

            return (
              <TableCell
                rowSpan={venueCount}
                className={`sticky left-0 z-10 bg-background group-hover:bg-muted/5 border-r text-sm !p-0 leading-none text-center align-top ${textColor} cursor-context-menu`}
                onContextMenu={(e) => {
                  if (onContextMenuDate) {
                    e.preventDefault()
                    onContextMenuDate(day.date, e.clientX, e.clientY)
                  }
                }}
              >
                <div className="flex flex-col items-center justify-start py-2 gap-0.5 sm:gap-1 bg-background">
                  <span className="font-bold text-xs sm:text-base">{day.displayDate.replace(/月/g,'')}</span>
                  <span className={`text-[10px] sm:text-xs scale-90 sm:scale-100 origin-center ${isHolidayOrSunday ? 'text-red-500' : 'text-muted-foreground'}`}>
                    ({day.dayOfWeek})
                  </span>
                  {holiday && (
                    <span className="text-[8px] sm:text-[10px] text-red-500 leading-tight break-all text-center px-0.5">
                      {holiday}
                    </span>
                  )}
                  {!holiday && customHoliday && (
                    <span className="text-[8px] sm:text-[10px] text-orange-500 leading-tight break-all text-center px-0.5">
                      休日
                    </span>
                  )}
                </div>
              </TableCell>
            )
          })()}

          {/* 店舗セル */}
          <TableCell className="sticky left-[32px] sm:static z-10 sm:z-auto bg-background group-hover:bg-muted/5 border-r venue-cell text-xs sm:text-sm font-medium !p-0 leading-none text-center">
            {(() => {
              const displayName = isTemporary && getVenueNameForDate
                ? getVenueNameForDate(venue.id, day.date)
                : venue.short_name

              return (
                <div className="flex flex-col items-center justify-center w-full h-full sm:flex-row sm:block">
                  <div className="sm:hidden flex flex-col items-center gap-0.5">
                    {displayName.split('').map((char, i) => (
                      <span key={i} className="leading-none">{char}</span>
                    ))}
                  </div>
                  <span className="hidden sm:inline">{displayName}</span>
                </div>
              )
            })()}
          </TableCell>

          {/* 午前セル */}
          <TimeSlotCell
            events={getEventsForSlot(day.date, venue.id, 'morning')}
            date={day.date}
            venue={venue.id}
            timeSlot="morning"
            availableStaff={shiftData[`${day.date}-morning`] || EMPTY_STAFF_LIST}
            categoryConfig={categoryConfig}
            getReservationBadgeClass={getReservationBadgeClass}
            onCancelConfirm={onCancelConfirm}
            onUncancel={onUncancel}
            onEdit={onEditPerformance}
            onDelete={onDeletePerformance}
            onAddPerformance={onAddPerformance}
            onToggleReservation={onToggleReservation}
            onDrop={onDrop}
            onContextMenuCell={onContextMenuCell}
            onContextMenuEvent={onContextMenuEvent}
            isBlocked={isSlotBlocked?.(day.date, venue.id, 'morning')}
            recruitmentPauseLabel={getRecruitmentPauseLabel?.(day.date, venue.id)}
            intervalWarningEventIds={intervalWarningEventIds}
            kitWarningEventIds={kitWarningEventIds}
          />

          {/* 午後セル */}
          <TimeSlotCell
            events={getEventsForSlot(day.date, venue.id, 'afternoon')}
            date={day.date}
            venue={venue.id}
            timeSlot="afternoon"
            availableStaff={shiftData[`${day.date}-afternoon`] || EMPTY_STAFF_LIST}
            categoryConfig={categoryConfig}
            getReservationBadgeClass={getReservationBadgeClass}
            onCancelConfirm={onCancelConfirm}
            onUncancel={onUncancel}
            onEdit={onEditPerformance}
            onDelete={onDeletePerformance}
            onAddPerformance={onAddPerformance}
            onDrop={onDrop}
            onToggleReservation={onToggleReservation}
            onContextMenuCell={onContextMenuCell}
            onContextMenuEvent={onContextMenuEvent}
            isBlocked={isSlotBlocked?.(day.date, venue.id, 'afternoon')}
            recruitmentPauseLabel={getRecruitmentPauseLabel?.(day.date, venue.id)}
            intervalWarningEventIds={intervalWarningEventIds}
            kitWarningEventIds={kitWarningEventIds}
          />

          {/* 夜セル */}
          <TimeSlotCell
            events={getEventsForSlot(day.date, venue.id, 'evening')}
            date={day.date}
            venue={venue.id}
            timeSlot="evening"
            availableStaff={shiftData[`${day.date}-evening`] || EMPTY_STAFF_LIST}
            categoryConfig={categoryConfig}
            getReservationBadgeClass={getReservationBadgeClass}
            onCancelConfirm={onCancelConfirm}
            onUncancel={onUncancel}
            onEdit={onEditPerformance}
            onToggleReservation={onToggleReservation}
            onDelete={onDeletePerformance}
            onAddPerformance={onAddPerformance}
            onDrop={onDrop}
            onContextMenuCell={onContextMenuCell}
            onContextMenuEvent={onContextMenuEvent}
            isBlocked={isSlotBlocked?.(day.date, venue.id, 'evening')}
            recruitmentPauseLabel={getRecruitmentPauseLabel?.(day.date, venue.id)}
            intervalWarningEventIds={intervalWarningEventIds}
            kitWarningEventIds={kitWarningEventIds}
          />

          {/* メモセル */}
          <MemoCell
            date={day.date}
            venue={venue.id}
            initialMemo={getMemo(day.date, venue.id)}
            onSave={onSaveMemo}
          />
        </TableRow>
      )
    })}
    </>
  )
})

export function ScheduleTable({
  viewConfig,
  dataProvider,
  eventHandlers,
  displayConfig,
  hideHeader = false,
  isSlotBlocked,
  isCustomHoliday,
  getRecruitmentPauseLabel,
}: ScheduleTableProps) {
  const { monthDays, stores, temporaryVenues = EMPTY_TEMP_VENUES } = viewConfig

  // 日付ごとの臨時会場（行数の計算と描画で同じものを使う）
  const tempVenuesByDate = useMemo(() => {
    const map = new Map<string, TemporaryVenue[]>()
    for (const day of monthDays) {
      map.set(day.date, temporaryVenues.filter(v => (v.temporary_dates || []).includes(day.date)))
    }
    return map
  }, [monthDays, temporaryVenues])

  // スマホ幅では画面の近くの日だけ中身を描く（スクロールを軽くするため）
  const containerRef = useRef<HTMLDivElement>(null)
  const isNarrow = useIsNarrowScreen()
  const dates = useMemo(() => monthDays.map(d => d.date), [monthDays])
  const getRowCount = useCallback(
    (date: string) => stores.length + (tempVenuesByDate.get(date)?.length ?? 0),
    [stores.length, tempVenuesByDate]
  )
  const { isWindowed, isDayRendered, getPlaceholderHeight } = useScheduleDayWindow({
    containerRef,
    dates,
    getRowCount,
    enabled: isNarrow,
  })

  return (
    <div
      ref={containerRef}
      className="overflow-x-auto -mx-2 sm:mx-0"
      data-schedule-scroll
      // 位置の補正は useScheduleDayWindow が自前で行うので、ブラウザの自動補正と二重にしない
      style={isWindowed ? { overflowAnchor: 'none' } : undefined}
    >
      <Table className="table-fixed w-full border-collapse min-w-[534px] sm:min-w-[700px] md:min-w-[800px]">
        <colgroup>
          <col className="w-[32px] sm:w-[40px] md:w-[48px]" />
          <col className="w-[24px] sm:w-[28px] md:w-[32px]" />
          <col />
          <col />
          <col />
          <col className="w-[160px]" />
        </colgroup>
        {!hideHeader && (
          <TableHeader>
            <TableRow className="bg-muted h-10">
              <TableHead className="sticky left-0 z-20 bg-muted border-r text-xs sm:text-sm font-bold !p-0 !h-auto text-center">
                <span className="hidden sm:inline">日付</span>
                <span className="sm:hidden">日</span>
              </TableHead>
              <TableHead className="sticky left-[32px] sm:static z-20 sm:z-auto bg-muted border-r text-xs sm:text-sm font-bold !p-0 !h-auto text-center">
                <span className="hidden sm:inline">会場</span>
                <span className="sm:hidden">店</span>
              </TableHead>
              <TableHead className="bg-muted border-r text-xs sm:text-sm font-bold whitespace-nowrap !p-0 !h-auto text-center">午前</TableHead>
              <TableHead className="bg-muted border-r text-xs sm:text-sm font-bold whitespace-nowrap !p-0 !h-auto text-center">午後</TableHead>
              <TableHead className="bg-muted border-r text-xs sm:text-sm font-bold whitespace-nowrap !p-0 !h-auto text-center">夜</TableHead>
              <TableHead className="bg-muted text-sm font-bold !p-0 !h-auto text-center">メモ</TableHead>
            </TableRow>
          </TableHeader>
        )}
        <TableBody>
          {monthDays.map(day => {
            // 通常の店舗と臨時会場を結合
            const tempVenuesForDay = tempVenuesByDate.get(day.date) ?? EMPTY_TEMP_VENUES

            // 画面から離れた日は、高さだけ合わせた空の行にする（スマホ幅のみ）
            if (!isDayRendered(day.date)) {
              return (
                <tr
                  key={`${day.date}-placeholder`}
                  data-date={day.date}
                  data-day-placeholder
                  aria-hidden
                  className="border-t-[3px] border-t-slate-400"
                  style={{ height: `${getPlaceholderHeight(day.date)}px`, scrollMarginTop: '140px' }}
                >
                  <td colSpan={6} className="p-0" />
                </tr>
              )
            }

            return (
              <ScheduleDayRows
                key={day.date}
                day={day}
                stores={stores}
                tempVenues={tempVenuesForDay}
                viewConfig={viewConfig}
                dataProvider={dataProvider}
                eventHandlers={eventHandlers}
                displayConfig={displayConfig}
                isSlotBlocked={isSlotBlocked}
                isCustomHoliday={isCustomHoliday}
                getRecruitmentPauseLabel={getRecruitmentPauseLabel}
              />
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
