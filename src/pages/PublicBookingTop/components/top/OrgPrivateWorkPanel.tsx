import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ChevronDown, ChevronUp, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { KeyVisualThumb } from '@/components/public-top/KeyVisualThumb'
import { useAuth } from '@/contexts/AuthContext'
import { knownCustomHoliday, useCustomHolidays } from '@/hooks/useCustomHolidays'
import { usePrivateBookingDeadlineDays } from '@/hooks/usePrivateBookingDeadlineDays'
import { loginUrlWithIntent } from '@/lib/authReturn'
import { isScenarioAcceptingPrivateBooking } from '@/lib/privateBookingAcceptance'
import { formatJstDateJa, toJstYmd } from '@/utils/jstDate'
import { privateGroupCreatePath } from '@/pages/PrivateBookingStart/paths'
import { PrivateBookingRequest } from '@/pages/PrivateBookingRequest/index'
import { PrivateBookingForm } from '@/pages/ScenarioDetailPage/components/PrivateBookingForm'
import { PrivateBookingPanel } from '@/pages/ScenarioDetailPage/components/PrivateBookingPanel'
import { ScenarioAbout } from '@/pages/ScenarioDetailPage/components/ScenarioAbout'
import { useBookingActions } from '@/pages/ScenarioDetailPage/hooks/useBookingActions'
import { usePrivateBooking } from '@/pages/ScenarioDetailPage/hooks/usePrivateBooking'
import { usePrivateBookingTabDraft } from '@/pages/ScenarioDetailPage/hooks/usePrivateBookingTabDraft'
import { useScenarioDetail } from '@/pages/ScenarioDetailPage/hooks/useScenarioDetail'
import { clearPrivateBookingTabDraft } from '@/pages/ScenarioDetailPage/privateBookingTabDraft'
import { candidateFeesIfKnown } from '@/pages/ScenarioDetailPage/utils/pricingUtils'

/** 枠の表を何日分ずつ出すか（えいきち 2026-12-09「最初の2週間、次の2週間で先へ」） */
const WINDOW_DAYS = 14

function durationText(minutes: number | null | undefined): string {
  if (!minutes) return ''
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h > 0 ? `${h}時間${m ? `${m}分` : ''}` : `${m}分`
}

/** 注意書きの 1 行目（帯に出す。全文は「あらすじ・注意事項を読む」で開く） */
function firstLine(text: string | null | undefined): string {
  return (text ?? '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? ''
}

/**
 * 組織トップ「貸切で遊ぶ」タブで作品を選んだあとの中身（えいきち 2026-12-09 OK）。
 * 作品ページの貸切タブと同じ部品（usePrivateBooking・PrivateBookingForm・PrivateBookingPanel・PrivateBookingRequest）を使う。
 * - 上に作品の帯（画像・人数・時間・料金・注意書きの 1 行目）。「あらすじ・注意事項を読む」でその場で開く。「作品ページで見る」も残す
 * - 枠の表は申し込める最初の日から 2 週間ずつ
 * - 選んだ候補は作品ページの貸切タブと同じ預かり（組織×作品）に入るので、確認画面・ログインから戻っても同じ選択に戻る
 * - 申し込みの確認は画面いっぱいに重ねて出す（作品ページと同じ確認画面）
 */
export function OrgPrivateWorkPanel({ workId, slug, onChangeWork }: { workId: string; slug: string; onChangeWork: () => void }) {
  const { user, isInitialized } = useAuth()
  const navigate = useNavigate()
  const [aboutOpen, setAboutOpen] = useState(false)
  const { scenario, events, stores, organizationId, isLoading, loadScenarioDetail } = useScenarioDetail(workId, slug)
  const acceptsPrivateBooking = scenario ? isScenarioAcceptingPrivateBooking(scenario) : true

  const { showPrivateBookingRequest, handlePrivateBookingRequest, handlePrivateBookingComplete, handleBackFromPrivateBooking } =
    useBookingActions({ events, onReload: loadScenarioDetail })

  const holidays = useCustomHolidays({ organizationSlug: slug })
  const { isCustomHoliday } = holidays
  const priceHoliday = knownCustomHoliday(holidays)
  const feePendingText = holidays.error ? '確認できません' : '確認中'
  const deadlineDays = usePrivateBookingDeadlineDays({ organizationId, organizationSlug: slug, scenarioId: scenario?.scenario_master_id })

  const {
    currentMonth, selectedStoreIds, selectedTimeSlots, MAX_SELECTIONS, availableStores, isNextMonthDisabled, isLoadingEvents,
    isAvailabilityReady, availabilityError, reloadAvailability, horizon, slotAvailability, slotStoreIds, monthDates,
    showMonthOf, setSelectedStoreIds, setSelectedTimeSlots, changeMonth, toggleTimeSlot,
  } = usePrivateBooking({ events, stores, scenarioId: workId, scenario, organizationId, isCustomHoliday, isActive: true })

  // 作品ページの貸切タブと同じ預かり（組織×作品×利用者）。タブはこの中では常に貸切
  const availableStoreIdsForDraft = useMemo(() => availableStores.map((s) => s.id), [availableStores])
  const noopSetTab = useCallback(() => {}, [])
  usePrivateBookingTabDraft({
    ready: !!scenario && !isLoading && stores.length > 0 && isInitialized,
    organizationId,
    scenarioMasterId: scenario?.scenario_master_id,
    userId: user?.id ?? null,
    acceptsPrivateBooking,
    availableStoreIds: availableStoreIdsForDraft,
    activeTab: 'private',
    setActiveTab: noopSetTab,
    selectedTimeSlots,
    setSelectedTimeSlots,
    selectedStoreIds,
    setSelectedStoreIds,
    currentMonth,
    showMonthOf,
  })

  const storeIdsForLinks = useMemo(
    () => selectedStoreIds.filter((id) => availableStores.some((s) => s.id === id)),
    [selectedStoreIds, availableStores],
  )
  const knownFees = useMemo(() => scenario ? candidateFeesIfKnown(
    scenario.participation_fee, scenario.participation_costs, selectedTimeSlots, priceHoliday,
  ) : [], [scenario, selectedTimeSlots, priceHoliday])
  const candidateFees = knownFees ?? []

  // 確認画面を重ねている間は、下のトップを動かさない
  useEffect(() => {
    if (!showPrivateBookingRequest) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [showPrivateBookingRequest])

  const completeWithClear = useCallback(() => {
    clearPrivateBookingTabDraft()
    setSelectedTimeSlots([])
    setSelectedStoreIds([])
    handlePrivateBookingComplete()
  }, [handlePrivateBookingComplete, setSelectedTimeSlots, setSelectedStoreIds])

  const scenarioPagePath = `/${slug}/scenario/${encodeURIComponent(scenario?.slug || workId)}?tab=private`
  const changeWorkButton = (
    <button type="button" onClick={onChangeWork} className="inline-flex items-center gap-1 text-xs text-purple-700 underline" data-testid="private-change-work">
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden />作品を変える
    </button>
  )

  if (isLoading && !scenario) {
    return <div className="space-y-2" aria-busy="true">{changeWorkButton}<div className="h-28 animate-pulse rounded-md bg-muted" /><div className="h-64 animate-pulse rounded-md bg-muted" /></div>
  }
  if (!scenario) {
    return (
      <div className="space-y-2">
        {changeWorkButton}
        <p className="rounded-md bg-muted/50 p-4 text-center text-sm text-muted-foreground">この作品は見つかりませんでした。作品を選び直してください。</p>
      </div>
    )
  }

  const today = toJstYmd(new Date())
  const outOfPeriod = (!!scenario.booking_start_date && today < scenario.booking_start_date) || (!!scenario.booking_end_date && today > scenario.booking_end_date)
  const players = scenario.player_count_min === scenario.player_count_max ? `${scenario.player_count_max}人` : `${scenario.player_count_min}〜${scenario.player_count_max}人`
  const feeMin = candidateFees.length ? Math.min(...candidateFees) : scenario.participation_fee
  const feeMax = candidateFees.length ? Math.max(...candidateFees) : undefined
  const caution = firstLine(scenario.caution)

  return (
    <div className="space-y-3" data-testid="private-work-panel">
      {changeWorkButton}

      {/* 作品の帯 */}
      <div className="rounded-md border bg-white p-2.5" data-testid="private-work-band">
        <div className="flex gap-3">
          <KeyVisualThumb src={scenario.key_visual_url} alt={scenario.scenario_title} seed={scenario.scenario_master_id || workId} width={120} className="h-[88px] w-[66px] shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-bold leading-snug">{scenario.scenario_title}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {players}・{durationText(scenario.duration)}
              {!!feeMin && <>・1人あたり ¥{feeMin.toLocaleString('ja-JP')}{feeMax && feeMax > feeMin ? `〜¥${feeMax.toLocaleString('ja-JP')}` : ''}</>}
            </p>
            {caution && <p className="mt-1 line-clamp-2 text-xs text-amber-800" data-testid="private-work-caution">注意：{caution}</p>}
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <button type="button" onClick={() => setAboutOpen((v) => !v)} className="inline-flex items-center gap-0.5 font-bold text-purple-700 underline" aria-expanded={aboutOpen} data-testid="private-work-about-toggle">
                {aboutOpen ? 'あらすじ・注意事項を閉じる' : 'あらすじ・注意事項を読む'}
                {aboutOpen ? <ChevronUp className="h-3.5 w-3.5" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />}
              </button>
              <Link to={scenarioPagePath} className="text-muted-foreground underline hover:text-foreground">作品ページで見る</Link>
            </div>
          </div>
        </div>
        {aboutOpen && <div className="mt-3" data-testid="private-work-about"><ScenarioAbout scenario={scenario} stores={stores} /></div>}
      </div>

      {!acceptsPrivateBooking || outOfPeriod ? (
        <p className="rounded-md border bg-gray-50 p-4 text-center text-sm text-muted-foreground">この作品はいま貸切を受け付けていません。</p>
      ) : (
        <>
          <PrivateBookingForm
            stores={availableStores}
            selectedStoreIds={selectedStoreIds}
            onStoreIdsChange={setSelectedStoreIds}
            currentMonth={currentMonth}
            onMonthChange={changeMonth}
            availableDates={monthDates}
            slotAvailability={slotAvailability}
            selectedSlots={selectedTimeSlots}
            onTimeSlotToggle={toggleTimeSlot}
            maxSelections={MAX_SELECTIONS}
            isCustomHoliday={isCustomHoliday}
            isNextMonthDisabled={isNextMonthDisabled}
            loading={isLoadingEvents}
            deadlineDays={deadlineDays}
            availabilityError={availabilityError}
            onRetryAvailability={reloadAvailability}
            horizon={horizon}
            slotStoreIds={slotStoreIds}
            windowDays={WINDOW_DAYS}
            storeDisplay="pills"
          />

          {selectedTimeSlots.length > 0 && (
            <div className="border border-purple-200 bg-purple-50 p-3">
              <div className="mb-2 text-xs text-purple-900">選択中の候補日時 ({selectedTimeSlots.length}/{MAX_SELECTIONS})</div>
              <div className="space-y-1">
                {selectedTimeSlots.map((item, index) => (
                  <div key={`${item.date}-${item.slot.label}`} className="flex items-center justify-between text-xs">
                    <span className="min-w-0 flex-1 pr-2 text-purple-900">
                      {index + 1}. {formatJstDateJa(item.date, true)} {item.slot.label} {item.slot.startTime}〜{item.slot.endTime}
                    </span>
                    <Button variant="ghost" size="sm" className="h-7 w-7 flex-shrink-0 p-0 hover:bg-purple-100" onClick={() => toggleTimeSlot(item.date, item.slot)} aria-label="この候補を外す">×</Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 店舗の住所の一覧（VenueAccess）はトップでは出さない（長くなるため。作品ページ・確認画面には出る） */}
          <PrivateBookingPanel
            participationFee={feeMin}
            maxParticipationFee={feeMax}
            feeUnknownText={knownFees ? null : feePendingText}
            maxParticipants={scenario.player_count_max}
            selectedTimeSlotsCount={selectedTimeSlots.length}
            isLoggedIn={!!user}
            availabilityReady={isAvailabilityReady}
            onRequestBooking={() => { void handlePrivateBookingRequest(!!user, `「${scenario.scenario_title}」の貸切リクエスト`) }}
            reservationDeadlineHours={events[0]?.reservation_deadline_hours ?? 0}
            hasPreReading={scenario.has_pre_reading}
            scenarioId={scenario.scenario_master_id}
            organizationSlug={slug}
            preferredStoreIds={storeIdsForLinks}
          />

          <div className="border border-purple-200 bg-purple-50 p-3">
            <p className="mb-2 text-sm text-purple-800">日程やメンバーが決まっていない場合</p>
            <Button
              variant="outline"
              className="w-full gap-2 border-purple-300 text-purple-700 hover:bg-purple-100"
              onClick={() => {
                const url = privateGroupCreatePath({ scenarioMasterId: scenario.scenario_master_id, organizationSlug: slug, storeIds: storeIdsForLinks, noDates: true })
                if (!user) { navigate(loginUrlWithIntent('login', url, `「${scenario.scenario_title}」の貸切グループ作成`)); return }
                navigate(url)
              }}
            >
              <Users className="h-4 w-4" />
              まずはメンバーを招待して貸切グループを作成
            </Button>
          </div>
        </>
      )}

      {showPrivateBookingRequest && createPortal(
        <div className="fixed inset-0 z-[60] overflow-y-auto bg-background" data-testid="private-request-overlay">
          <PrivateBookingRequest
            scenarioTitle={scenario.scenario_title}
            scenarioId={scenario.scenario_master_id}
            participationFee={scenario.participation_fee}
            participationCosts={scenario.participation_costs}
            maxParticipants={scenario.player_count_max}
            scenarioDuration={scenario.duration}
            weekendDuration={scenario.weekend_duration ?? null}
            selectedTimeSlots={selectedTimeSlots}
            selectedStoreIds={selectedStoreIds}
            stores={stores}
            organizationSlug={slug}
            onBack={handleBackFromPrivateBooking}
            onComplete={completeWithClear}
            onSubmitted={clearPrivateBookingTabDraft}
          />
        </div>,
        document.body,
      )}
    </div>
  )
}
