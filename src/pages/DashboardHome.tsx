import { useState, useEffect, useMemo, useCallback } from 'react'
import { logger } from '@/utils/logger'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/layout/PageHeader'
import { ListSkeleton, EmptyState } from '@/components/patterns/list'
import { StatCard, StatGrid } from '@/components/patterns/stat/StatCard'
import {
  Store,
  Calendar as CalendarIcon,
  Users,
  BookOpen,
  Clock,
  Settings,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Globe,
  UserCircle,
  HelpCircle,
  Sparkles,
  ArrowRight,
  LayoutDashboard
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { devDb } from '@/components/ui/DevField'
import { useOrganization } from '@/hooks/useOrganization'
import { staffApi, scheduleApi, storeApi, scenarioApi } from '@/lib/api'
import { fetchStaffWithAssignments } from '@/lib/staffAssignmentsQuery'
import { showToast } from '@/utils/toast'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, isToday, addMonths, subMonths, parseISO } from '@/lib/dateFns'
import { ja } from 'date-fns/locale'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { PerformanceModal } from '@/components/schedule/PerformanceModal'
import { MonthlyBalanceSection } from './DashboardHome/MonthlyBalanceSection'
import { ConflictWarningModal } from '@/components/schedule/ConflictWarningModal'
import { useEventOperations } from '@/hooks/useEventOperations'
import type { Store as StoreType, Scenario, Staff as StaffType } from '@/types'
import type { ScheduleEvent } from '@/types/schedule'

interface DashboardHomeProps {
  onPageChange: (pageId: string) => void
}

export function DashboardHome({ onPageChange }: DashboardHomeProps) {
  const { user, isAdmin } = useAuth()
  const { organization } = useOrganization()
  const [mySchedule, setMySchedule] = useState<ScheduleEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [staffName, setStaffName] = useState('')
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [storeCount, setStoreCount] = useState<number | null>(null)  // オンボーディング用

  // PerformanceModal 用マスタデータ（遅延ロード）
  const [modalStores, setModalStores] = useState<StoreType[]>([])
  const [modalScenarios, setModalScenarios] = useState<Scenario[]>([])
  const [modalStaff, setModalStaff] = useState<StaffType[]>([])
  
  // 予約サイトのベースパス
  const bookingBasePath = organization?.slug ? `/${organization.slug}` : ''

  // スケジュール取得（useEventOperations の fetchSchedule としても使用）
  const fetchMyData = useCallback(async () => {
    if (!user?.id) return
    try {
      setLoading(true)
      const staff = await staffApi.getByUserId(user.id)
      if (!staff) {
        logger.log('スタッフ情報が見つかりません')
        return
      }
      setStaffName(staff.name)
      const startDate = format(startOfMonth(subMonths(currentMonth, 1)), 'yyyy-MM-dd')
      const endDate = format(endOfMonth(addMonths(currentMonth, 1)), 'yyyy-MM-dd')
      const events = await scheduleApi.getMySchedule(staff.name, startDate, endDate)
      setMySchedule(events as unknown as ScheduleEvent[])
    } catch (error) {
      logger.error('データ取得エラー:', error)
    } finally {
      setLoading(false)
    }
  }, [user?.id, currentMonth])

  useEffect(() => {
    fetchMyData()
  }, [fetchMyData])

  // 公演操作フック（保存・削除・重複チェック・履歴記録を一元管理）
  const {
    isPerformanceModalOpen,
    editingEvent,
    isConflictWarningOpen,
    conflictInfo,
    handleEditPerformance,
    handleCloseModal,
    handleSavePerformance,
    handleDeletePerformance,
    handleConflictContinue,
    setIsConflictWarningOpen,
    handleParticipantChange,
  } = useEventOperations({
    events: mySchedule,
    setEvents: setMySchedule,
    stores: modalStores,
    scenarios: modalScenarios,
    fetchSchedule: fetchMyData,
  })

  // スタッフ用実績計算（今月分のみ）
  const myStats = useMemo(() => {
    const start = startOfMonth(currentMonth)
    const end = endOfMonth(currentMonth)
    const startStr = format(start, 'yyyy-MM-dd')
    const endStr = format(end, 'yyyy-MM-dd')

    const thisMonthEvents = mySchedule.filter(event => {
      return event.date >= startStr && event.date <= endStr
    })

    const count = thisMonthEvents.length
    const salary = thisMonthEvents.reduce((sum, event) => {
      const gmCost = (event as any).scenarios?.gm_costs || 0
      return sum + gmCost
    }, 0)

    return { count, salary }
  }, [mySchedule, currentMonth])

  // オンボーディング: 店舗数を取得（管理者のみ）
  useEffect(() => {
    const fetchStoreCount = async () => {
      if (!isAdmin) return
      try {
        const stores = await storeApi.getAll()
        setStoreCount(stores.length)
      } catch (error) {
        logger.error('Failed to fetch store count:', error)
      }
    }
    fetchStoreCount()
  }, [isAdmin])

  // 直近の予定（今日以降の直近5件）
  const upcomingEvents = useMemo(() => {
    const today = new Date()
    const todayStr = format(today, 'yyyy-MM-dd')
    
    // 今日以降の予定を日付・時間順にソートして直近5件を取得
    return mySchedule
      .filter(event => event.date >= todayStr)
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date)
        return a.start_time.localeCompare(b.start_time)
      })
      .slice(0, 5)
  }, [mySchedule])

  // カレンダー用の日付生成
  const calendarDays = useMemo(() => {
    const start = startOfMonth(currentMonth)
    const end = endOfMonth(currentMonth)
    const days = eachDayOfInterval({ start, end })
    
    // 月の開始日の曜日（0: 日曜日, 1: 月曜日...）
    const startDay = getDay(start)
    
    // 前月の空白を埋めるためのプレースホルダー
    const blanks = Array(startDay).fill(null)
    
    return [...blanks, ...days]
  }, [currentMonth])

  // その日のイベントを取得
  const getEventsForDate = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd')
    return mySchedule.filter(event => event.date === dateStr)
  }

  // 選択された日のイベント
  const selectedDateEvents = useMemo(() => {
    if (!selectedDate) return []
    return getEventsForDate(selectedDate)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, mySchedule])

  const handleDateClick = (date: Date) => {
    setSelectedDate(date)
    const events = getEventsForDate(date)
    if (events.length > 0) {
      setIsDetailOpen(true)
    }
  }

  // 公演を開くたび、現在の担当表を含むマスタデータを取得する。
  const loadModalData = useCallback(async () => {
    try {
      const [stores, scenarios, staff] = await Promise.all([
        storeApi.getAll(),
        scenarioApi.getAll(),
        fetchStaffWithAssignments(),
      ])
      setModalStores(stores)
      setModalScenarios(scenarios)
      setModalStaff(staff)
      return true
    } catch (error) {
      logger.error('モーダルデータ取得エラー:', error)
      showToast.error('公演の編集に必要な情報を取得できませんでした。もう一度公演を開いてください。')
      return false
    }
  }, [])

  // 公演クリック → マスタデータをロードしてから PerformanceModal を開く
  // venue フィールドは UUID(store_id) を期待するため、store_id があれば上書きする
  // （getMySchedule は venue に店舗名を返すが、useEventOperations は UUID を期待する）
  const handleEventClick = useCallback(async (event: ScheduleEvent) => {
    if (!await loadModalData()) return
    const normalizedEvent: ScheduleEvent = {
      ...event,
      venue: event.store_id || event.venue,
    }
    handleEditPerformance(normalizedEvent)
  }, [loadModalData, handleEditPerformance])

  // ナビゲーションメニュー（ロールに応じて表示）
  const navigationTabs = useMemo(() => {
    const commonTabs = [
      { id: bookingBasePath, label: '予約サイト', icon: Globe, color: 'bg-blue-100 text-blue-800' },
      { id: 'schedule', label: 'スケジュール', icon: CalendarIcon, color: 'bg-green-100 text-green-800' },
      { id: 'shift-submission', label: 'シフト提出', icon: Clock, color: 'bg-indigo-100 text-indigo-800' },
      { id: 'gm-availability', label: 'GM確認', icon: Clock, color: 'bg-yellow-100 text-yellow-800' },
      { id: 'staff-profile', label: '担当作品', icon: UserCircle, color: 'bg-pink-100 text-pink-800' },
      { id: 'manual', label: 'マニュアル', icon: HelpCircle, color: 'bg-gray-100 text-gray-800' },
    ]
    
    const adminTabs = [
      { id: 'reservations', label: '予約管理', icon: CalendarIcon, color: 'bg-red-100 text-red-800' },
      { id: 'scenarios', label: 'シナリオ', icon: BookOpen, color: 'bg-orange-100 text-orange-800' },
      { id: 'staff', label: 'スタッフ', icon: Users, color: 'bg-purple-100 text-purple-800' },
      { id: 'stores', label: '店舗', icon: Store, color: 'bg-teal-100 text-teal-800' },
      { id: 'settings', label: '設定', icon: Settings, color: 'bg-slate-100 text-slate-800' },
    ]
    
    if (isAdmin) {
      return [...commonTabs, ...adminTabs]
    }
    return commonTabs
  }, [isAdmin, bookingBasePath])

  // オンボーディングが必要かどうか（管理者で店舗が0件）
  // 予約サイトの公開承認前の組織（他店が自分で登録した直後など）には「はじめの手順」を出す
  const needsOnboarding = isAdmin && !!organization && organization.booking_site_status !== 'approved'

  return (
    <div className="space-y-8 pb-20">
      <PageHeader
        title={<><LayoutDashboard className="h-5 w-5 text-primary" />ダッシュボード</>}
        description="今日の予定と組織の状況"
      />

      {/* はじめの手順（予約サイト公開の承認前だけ） */}
      {needsOnboarding && (
        <Card className="bg-gradient-to-r from-primary/5 to-primary/10 border-primary/20 rounded-2xl shadow-sm">
          <CardContent className="p-6">
            <div className="flex items-start gap-4">
              <div className="p-3 rounded-2xl bg-primary/15">
                <Sparkles className="h-6 w-6 text-primary" />
              </div>
              <div className="flex-1 space-y-3">
                <div>
                  <h3 className="text-lg font-bold mb-1">ようこそ、{organization?.name}さん</h3>
                  <p className="text-sm text-muted-foreground">
                    管理機能はこのまま無料でお試しいただけます。予約サイトは最初からお客様に公開されています。MMQトップや作品一覧に載るのは、掲載の申請を MMQ 運営が確認してからです。
                  </p>
                </div>
                <ol className="space-y-2 text-sm">
                  <li className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">1. 店舗を確認する</span>
                    <Button variant="outline" size="sm" className="h-7 gap-1" onClick={() => onPageChange('stores')}>
                      <Store className="h-3.5 w-3.5" />店舗{storeCount !== null ? `（${storeCount}件）` : ''}
                    </Button>
                  </li>
                  <li className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">2. 公演する作品を追加する</span>
                    <span className="text-muted-foreground">共通マスタから選び、参加費を入れます</span>
                    <Button variant="outline" size="sm" className="h-7 gap-1" onClick={() => onPageChange('scenarios')}>
                      <BookOpen className="h-3.5 w-3.5" />シナリオ
                    </Button>
                  </li>
                  <li className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">3. 公演を入れて公開する</span>
                    <span className="text-muted-foreground">追加した公演は「非公開」です。公演の「非公開」を押すと「公開中」になり、予約を受け付けます</span>
                    <Button variant="outline" size="sm" className="h-7 gap-1" onClick={() => onPageChange('schedule')}>
                      <CalendarIcon className="h-3.5 w-3.5" />スケジュール
                    </Button>
                  </li>
                  <li className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">4. 予約サイトを見てみる</span>
                    <span className="text-muted-foreground">公開中の公演はお客様も見て予約できます（「MMQ運営の確認前」と表示されます）</span>
                    {bookingBasePath && (
                      <Button variant="outline" size="sm" className="h-7 gap-1" asChild>
                        <a href={bookingBasePath} target="_blank" rel="noopener noreferrer">
                          予約サイト<ArrowRight className="h-3.5 w-3.5" />
                        </a>
                      </Button>
                    )}
                  </li>
                  <li className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">5. MMQトップ・作品一覧への掲載を申請する</span>
                    {organization?.booking_site_status === 'pending' ? (
                      <Badge variant="secondary">申請中・運営の確認待ち</Badge>
                    ) : (
                      <Button size="sm" className="h-7 gap-1" onClick={() => onPageChange('settings?tab=organization-info')}>
                        <Settings className="h-3.5 w-3.5" />組織情報から申請
                      </Button>
                    )}
                  </li>
                </ol>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 直近の出勤予定 と マイスケジュール を2カラム（PC時） */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. 直近の出勤予定 — カード全体がグリッドアイテム */}
        <div className="rounded-2xl border border-border/60 bg-card flex flex-col overflow-hidden">
          {/* カード内ヘッダー */}
          <div className="flex items-center gap-2 px-4 pt-4 pb-3 border-b border-border/40">
            <div className="p-1.5 rounded-xl bg-primary/10">
              <Clock className="h-4 w-4 text-primary" />
            </div>
            <h2 className="text-base font-semibold">直近の出勤予定</h2>
            {upcomingEvents.length > 0 && (
              <span className="text-xs text-muted-foreground">（{upcomingEvents.length}件）</span>
            )}
          </div>

          {/* コンテンツ */}
          {loading && staffName === '' ? (
            <div className="flex-1 p-4">
              <ListSkeleton rows={4} variant="row" />
            </div>
          ) : upcomingEvents.length > 0 ? (
            <div className="flex-1 divide-y divide-border/40">
              {upcomingEvents.map(event => (
                <div
                  key={event.id}
                  className="px-4 py-3 flex items-center gap-3 cursor-pointer hover:bg-primary/5 transition-colors"
                  onClick={() => handleEventClick(event)}
                >
                  <div className="text-center flex-shrink-0 w-11 bg-primary/10 rounded-xl py-1.5">
                    <div className="text-sm font-semibold text-primary leading-tight">
                      {format(parseISO(event.date), 'M/d')}
                    </div>
                    <div className="text-[10px] text-primary/60">
                      {format(parseISO(event.date), 'EEE', { locale: ja })}
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">
                      {event.category === 'mtg'
                        ? 'MTG'
                        : event.scenarios?.title || event.scenario || 'タイトル未定'}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {event.start_time?.slice(0, 5) || ''}〜 @ {(event as any).stores?.name || event.venue}
                    </div>
                  </div>
                  <div className="flex-shrink-0 text-xs text-muted-foreground tabular-nums">
                    {event.current_participants}/{event.max_participants ?? (event as any).capacity ?? 8}名
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <EmptyState title="直近の予定はありません" />
            </div>
          )}
        </div>

        {/* 2. マイスケジュール — カード全体がグリッドアイテム */}
        <div className="rounded-2xl border border-border/60 bg-card flex flex-col overflow-hidden">
          {/* カード内ヘッダー */}
          <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-border/40">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-xl bg-primary/10">
                <CalendarIcon className="h-4 w-4 text-primary" />
              </div>
              <h2 className="text-base font-semibold">マイスケジュール</h2>
            </div>
            <div className="flex items-center gap-0.5 bg-muted/50 rounded-xl p-1">
              <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg" onClick={() => setCurrentMonth(prev => subMonths(prev, 1))}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm font-medium w-20 text-center">
                {format(currentMonth, 'yyyy年M月')}
              </span>
              <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg" onClick={() => setCurrentMonth(prev => addMonths(prev, 1))}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* カレンダーコンテンツ */}
          <div className="flex-1 p-4">
            <div className="grid grid-cols-7 mb-2 text-center text-xs text-muted-foreground font-medium">
              <div className="text-red-400">日</div>
              <div>月</div>
              <div>火</div>
              <div>水</div>
              <div>木</div>
              <div>金</div>
              <div className="text-blue-400">土</div>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {calendarDays.map((day, index) => {
                if (!day) return <div key={`blank-${index}`} className="aspect-square" />
                const dateStr = format(day, 'yyyy-MM-dd')
                const dayEvents = getEventsForDate(day)
                const hasEvent = dayEvents.length > 0
                return (
                  <div
                    key={dateStr}
                    className={`
                      aspect-square rounded-xl flex flex-col items-center justify-start pt-1.5 cursor-pointer transition-all
                      ${isToday(day) ? 'bg-primary/10 ring-1 ring-primary/30 font-bold' : 'hover:bg-muted/60'}
                      ${hasEvent && !isToday(day) ? 'bg-primary/5' : ''}
                    `}
                    onClick={() => handleDateClick(day)}
                  >
                    <span className={`text-xs sm:text-sm leading-none ${getDay(day) === 0 ? 'text-red-400' : getDay(day) === 6 ? 'text-blue-400' : isToday(day) ? 'text-primary' : ''}`}>
                      {format(day, 'd')}
                    </span>
                    {hasEvent && (
                      <div className="flex gap-0.5 mt-1 flex-wrap justify-center px-1">
                        {dayEvents.slice(0, 3).map((_, i) => (
                          <div key={i} className="w-1 h-1 rounded-full bg-primary/50 shrink-0" />
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 3. クイックリンク */}
      <section>
        <h2 className="text-base font-semibold mb-4">クイックメニュー</h2>
        <div className="grid grid-cols-3 sm:grid-cols-3 gap-3">
          {navigationTabs.map((tab) => {
            const Icon = tab.icon
            const [bgColor, textColor] = tab.color.split(' ')
            return (
              <button
                key={tab.id}
                className="group rounded-2xl border border-border/60 bg-card hover:shadow-md transition-all duration-200 hover:-translate-y-0.5 p-4 flex flex-col items-center justify-center text-center gap-2.5 cursor-pointer focus:outline-none"
                onClick={() => onPageChange(tab.id)}
              >
                <div className={`p-3 rounded-2xl ${bgColor} transition-transform group-hover:scale-105`}>
                  <Icon className={`h-5 w-5 ${textColor}`} />
                </div>
                <span className="text-sm font-medium text-foreground">{tab.label}</span>
              </button>
            )
          })}
        </div>
      </section>

      {/* 4. スタッフ向け統計情報（出勤数・給与概算）- 全員に表示 */}
      <section>
        <h2 className="text-base font-semibold mb-4">今月の実績（概算）</h2>
        <StatGrid className="md:grid-cols-2">
          <StatCard label="出勤回数" value={<span {...devDb('schedule_events.filter(gm).count()')}>{myStats.count}<span className="text-sm font-normal text-muted-foreground ml-1">回</span></span>} />
          <StatCard label="報酬見込み" value={<span {...devDb('schedule_events.sum(gm_costs)')}>¥{myStats.salary.toLocaleString()}</span>} />
        </StatGrid>
      </section>

      {/* 今月の収支（実際の入金・出金を項目ごと）: 組織の管理者だけ */}
      {user?.role === 'admin' && <MonthlyBalanceSection />}

      {/* 公演編集ダイアログ */}
      <PerformanceModal
        isOpen={isPerformanceModalOpen}
        onClose={handleCloseModal}
        onSave={handleSavePerformance}
        mode="edit"
        event={editingEvent}
        stores={modalStores}
        scenarios={modalScenarios}
        staff={modalStaff}
        events={mySchedule}
        eventsScope="mine"
        onParticipantChange={handleParticipantChange}
        onDeleteEvent={handleDeletePerformance}
      />

      {/* 重複チェック警告ダイアログ */}
      <ConflictWarningModal
        isOpen={isConflictWarningOpen}
        onClose={() => setIsConflictWarningOpen(false)}
        onContinue={handleConflictContinue}
        conflictInfo={conflictInfo}
      />

      {/* 日付詳細ダイアログ */}
      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent fixedSize="form-sm" className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarIcon className="h-5 w-5 text-primary" />
              {selectedDate && format(selectedDate, 'M月d日(EEE)', { locale: ja })}のシフト
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            {selectedDateEvents.map((event, i) => {
              // タイトル表示ロジック: MTGカテゴリ → シナリオタイトル → 「タイトル未定」
              const displayTitle = event.category === 'mtg'
                ? 'MTG'
                : event.scenarios?.title || event.scenario || 'タイトル未定'
              return (
              <div key={i} className="bg-muted/50 p-4 rounded-lg border">
                <div className="flex items-start justify-between mb-2">
                   <h3 className="font-bold text-lg">{displayTitle}</h3>
                   <Badge>{event.start_time?.slice(0, 5) || ''} - {event.end_time?.slice(0, 5) || ''}</Badge>
                </div>
                <div className="flex flex-col gap-1 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4" />
                    <span>{(event as any).stores?.name || event.venue}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4" />
                    <span>予約: {event.current_participants}名</span>
                  </div>
                </div>
              </div>
              )
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
