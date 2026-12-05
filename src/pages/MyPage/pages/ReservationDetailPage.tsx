/**
 * マイページの予約詳細（Figma「プロトタイプ（スマホ全画面）」）。
 * - 通常の予約: 74:671 予約詳細 → 74:737 人数を変える / 74:779 予約の取り消し
 * - 貸切: 71:401 予約詳細（申込中）・71:1162 予約詳細（確定）
 * 人数を変える・予約の取り消しは同じ URL のまま画面を切り替え、「‹」で予約詳細に戻る。
 */
import { RESERVATION_SOURCE } from '@/lib/constants'
import {
  getCustomerPrivateBookingStatusDescription,
  getCustomerPrivateBookingStatusLabel,
} from '@/lib/constants/reservationStatus'
import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { MessageCircle, Users } from 'lucide-react'
import { InviteShareButton } from '@/components/InviteShareButton'
import { PageBar } from '@/components/renewal/PageBar'
import { AddToCalendarButton } from '@/components/patterns/schedule/AddToCalendarButton'
import { OpenMapButton } from '@/components/patterns/schedule/OpenMapButton'
import { absolutePageUrl } from '@/components/patterns/schedule'
import { mapSearchUrl, type CalendarEventInput } from '@/lib/calendarEvent'
import { ParticipantCountView } from './reservationDetail/ParticipantCountView'
import { ReservationCancelView, cancelFeeRows } from './reservationDetail/ReservationCancelView'
import { PrivateRequestWithdrawSection } from './reservationDetail/PrivateRequestWithdrawSection'
import {
  ACTION_TILE, DETAIL_PAGE_BG, DetailRow, DetailRows, DetailSection, SECONDARY_BUTTON,
} from './reservationDetail/detailParts'
import { reservationPriceBreakdown } from '../utils/reservationPriceBreakdown'
import { PrivateGroupInquiryDialog } from '../components/PrivateBookingCards/PrivateGroupInquiryDialog'
import { useBookingNotices } from '@/pages/ScenarioDetailPage/components/useBookingNotices'
import { formatDeadline } from '@/lib/cancellationSummary'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import {
  useReservationDetailQuery, useCurrentSeatsQuery,
  useCancelReservationMutation,
  useUpdateParticipantCountMutation,
} from '../hooks/useReservationDetailQuery'
import { toJstYmd, formatJstTime, formatJstMonthDay, formatJstDateTime } from '@/utils/jstDate'
import { candidateTimeSlotFromDb } from '@/lib/timeSlot'
import { cn } from '@/lib/utils'

type DetailView = 'detail' | 'count' | 'cancel'

const yen = (value: number) => `${value.toLocaleString()}円`

/** 公演日までの日数（日本時間の日付どうし）。過ぎていれば負 */
export function daysUntil(dateYmd: string, today: string = toJstYmd(new Date())): number {
  const a = Date.parse(`${dateYmd}T00:00:00Z`)
  const b = Date.parse(`${today}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN
  return Math.round((a - b) / 86400000)
}

/** 「公演まであと6日」「本日公演」「公演は終わりました」 */
export function countdownLabel(dateYmd: string, today?: string): string | null {
  const days = daysUntil(dateYmd, today)
  if (!Number.isFinite(days)) return null
  if (days > 0) return `公演まであと${days}日`
  if (days === 0) return '本日公演'
  return '公演は終わりました'
}

export function ReservationDetailPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()
  const reservationId = location.pathname.split('/').pop()

  const [view, setView] = useState<DetailView>('detail')
  const [editParticipantCount, setEditParticipantCount] = useState(0)
  const [inquiryOpen, setInquiryOpen] = useState(false)
  const [allNoticesOpen, setAllNoticesOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  const { data, isLoading } = useReservationDetailQuery(reservationId)
  const reservation = data?.reservation ?? null
  const store = data?.store ?? null
  const scenario = data?.scenario ?? null
  const organization = data?.organization ?? null
  const canCancelByPolicy = data?.canCancelByPolicy ?? false

  const maxParticipants = reservation?.schedule_events?.max_participants ?? scenario?.player_count_max ?? 4
  const { data: maxSelectableCount = 0 } = useCurrentSeatsQuery(
    reservation?.schedule_event_id ?? undefined,
    reservation?.participant_count ?? 0,
    maxParticipants,
    view === 'count'
  )

  const isPrivateBookingRequest = reservation?.reservation_source === RESERVATION_SOURCE.WEB_PRIVATE
  const isPrivateEvent = Boolean(isPrivateBookingRequest || reservation?.schedule_events?.is_private_booking)
  const isPendingPrivate = Boolean(isPrivateBookingRequest && reservation && ['pending', 'pending_gm', 'gm_confirmed', 'pending_store'].includes(reservation.status))
  const { notices } = useBookingNotices({
    mode: isPrivateEvent ? 'private' : 'schedule',
    storeId: store?.id ?? reservation?.store_id ?? null,
    organizationSlug: reservation && !isPendingPrivate && reservation.status !== 'cancelled' ? organization?.slug : null,
  })

  const backToMyPage = () => navigate(isPrivateEvent ? '/mypage?sub=private' : '/mypage')

  const cancelMutation = useCancelReservationMutation(reservationId ?? '', () => {
    toast.success('予約を取り消しました')
    navigate('/mypage')
  })

  const updateCountMutation = useUpdateParticipantCountMutation(
    reservationId ?? '',
    reservation?.schedule_event_id,
    reservation?.organization_id
  )

  const openCountView = () => {
    if (!reservation) return
    setEditParticipantCount(reservation.participant_count)
    setView('count')
    window.scrollTo(0, 0)
  }

  const openCancelView = () => {
    setView('cancel')
    window.scrollTo(0, 0)
  }

  const handleEditConfirm = async () => {
    if (!reservation || editParticipantCount === reservation.participant_count) { setView('detail'); return }
    try {
      await updateCountMutation.mutateAsync({ newCount: editParticipantCount, oldCount: reservation.participant_count, reservation })
      toast.success('参加人数を変更しました')
      setView('detail')
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '人数変更に失敗しました'
      toast.error(errorMessage)
    }
  }

  if (isLoading) {
    return (
      <div className={cn('min-h-screen mypage-shell', DETAIL_PAGE_BG)}>
        <PageBar title="予約詳細" onBack={() => navigate('/mypage')} />
        <div className="py-16 text-center text-muted-foreground">読み込み中...</div>
      </div>
    )
  }

  if (!reservation) {
    return (
      <div className={cn('min-h-screen mypage-shell', DETAIL_PAGE_BG)}>
        <PageBar title="予約詳細" onBack={() => navigate('/mypage')} />
        <div className="px-4 py-16 text-center">
          <p className="mb-4 text-muted-foreground">予約が見つかりませんでした</p>
          <button type="button" onClick={() => navigate('/mypage')} className={cn(SECONDARY_BUTTON, 'mx-auto max-w-xs')}>マイページに戻る</button>
        </div>
      </div>
    )
  }

  const perf = reservation.schedule_events?.date
    ? { date: reservation.schedule_events.date, time: reservation.schedule_events.start_time }
    : reservation.requested_datetime
      ? { date: toJstYmd(reservation.requested_datetime), time: formatJstTime(reservation.requested_datetime) }
      : { date: '', time: '' }
  const isStaffParticipation = reservation.reservation_source === RESERVATION_SOURCE.STAFF_PARTICIPATION
  const isCancelled = reservation.status === 'cancelled'
  // 確定した貸切は通常の予約と同じ「予約確定」（見本 71:1162）
  const statusLabel = isPrivateBookingRequest && reservation.status !== 'confirmed'
    ? (isPendingPrivate ? `貸切・${getCustomerPrivateBookingStatusLabel(reservation.status)}` : getCustomerPrivateBookingStatusLabel(reservation.status))
    : ({ confirmed: '予約確定', pending: '確認中', cancelled: 'キャンセル済み', checked_in: '受付済み' } as Record<string, string>)[reservation.status] ?? reservation.status
  const paymentLabel = isStaffParticipation
    ? 'スタッフ参加'
    : reservation.payment_status === 'paid' ? '支払い済み'
      : reservation.payment_status === 'refunded' ? '返金済み'
        : '当日、店舗で'

  const canCancel = Boolean(user) && reservation.status === 'confirmed' && canCancelByPolicy
  const freeCancelDeadlineLabel = data?.freeCancelDeadline ? formatDeadline(new Date(data.freeCancelDeadline)) : null
  const decreaseDeadlineLabel = data?.decreaseDeadline ? formatDeadline(new Date(data.decreaseDeadline)) : null
  // 取消できないときは店舗の問い合わせフォームへ（電話番号は出さない。社長決定 2026-10-11、点検 2）
  // #1064: 期限や料金が分からないときに「期限を過ぎた」「キャンセル料がかかります」と言い切らない
  const nowMs = Date.now()
  const freeDeadlinePassed = data?.freeCancelDeadline ? Date.parse(data.freeCancelDeadline) <= nowMs : false
  const perfStartMs = data?.performanceStartAt ? Date.parse(data.performanceStartAt) : NaN
  const feeAppliesNow = Number.isFinite(perfStartMs) && (data?.cancelFees ?? []).some(
    fee => fee.fee_percentage > 0 && perfStartMs - fee.hours_before * 3600000 <= nowMs,
  )
  const cancelBlockedReason = !canCancel && reservation.status === 'confirmed'
    ? freeDeadlinePassed
      ? `無料で取り消せる期限${freeCancelDeadlineLabel ? `（${freeCancelDeadlineLabel}）` : ''}を過ぎたため、マイページからは取り消せません。取り消し・変更は「店舗に問い合わせる」からご連絡ください${feeAppliesNow ? `（キャンセル料がかかります${data?.cancelFeeSteps ? `: ${data.cancelFeeSteps}` : ''}）` : ''}。`
      : 'この予約はマイページからは取り消せません。取り消し・変更は「店舗に問い合わせる」からご連絡ください。'
    : null
  const datetimeShort = perf.date ? `${formatJstMonthDay(perf.date, true)}${perf.time ? ` ${perf.time.slice(0, 5)}` : ''}` : ''
  // 通常予約の金額はサーバー確定金額（final_price）を正とする（公開前検証 P2）
  const price = reservationPriceBreakdown(reservation)
  const title = scenario?.title || reservation.title || '公演'
  const scenarioPath = scenario?.id
    ? (organization?.slug ? `/${organization.slug}/scenario/${scenario.slug || scenario.id}` : `/scenario/${scenario.slug || scenario.id}`)
    : null

  // 確定した（まだ終わっていない）予約だけ「カレンダー」「地図」「友だちを誘う」
  const isUpcomingConfirmed = ['confirmed', 'checked_in'].includes(reservation.status) && Boolean(perf.date) && perf.date >= toJstYmd(new Date())
  const calendarEvent: CalendarEventInput | null = isUpcomingConfirmed && perf.time
    ? {
      scenarioTitle: title,
      kind: isPrivateEvent ? 'private' : 'open',
      date: perf.date,
      startTime: perf.time,
      endTime: reservation.schedule_events?.end_time ?? null,
      durationMinutes: scenario?.duration ?? null,
      storeName: store?.name ?? null,
      address: store?.address ?? null,
      reservationNumber: reservation.reservation_number ?? null,
      pageUrl: absolutePageUrl(`/mypage/reservation/${reservation.id}`),
    }
    : null

  const canEdit = reservation.status === 'confirmed' && data?.canChangeByPolicy === true
  // 人数を減らせる期限は予約時に決まった変更期限（点検 5）
  const canDecrease = canEdit && data?.canDecreaseByPolicy === true

  const summary = {
    title,
    datetimeLabel: datetimeShort,
    storeName: store?.name ?? null,
    participantCount: reservation.participant_count,
  }

  if (view === 'count') {
    return (
      <ParticipantCountView
        summary={summary}
        value={editParticipantCount}
        onValueChange={setEditParticipantCount}
        maxSelectableCount={maxSelectableCount}
        canDecrease={canDecrease}
        decreaseDeadlineLabel={decreaseDeadlineLabel}
        unitPrice={price.unitPrice}
        currentTotal={price.total}
        currentDiscount={price.discount}
        canSubmit={canEdit}
        isPending={updateCountMutation.isPending}
        onConfirm={handleEditConfirm}
        onBack={() => setView('detail')}
      />
    )
  }

  if (view === 'cancel') {
    return (
      <ReservationCancelView
        summary={{ ...summary, reservationNumber: reservation.reservation_number ?? null }}
        freeDeadlineLabel={freeCancelDeadlineLabel}
        feeRows={cancelFeeRows(data?.performanceStartAt ? new Date(data.performanceStartAt) : null, data?.cancelFees)}
        isOpenEvent={!isPrivateEvent}
        couponDiscount={reservation.discount_amount ?? null}
        isPending={cancelMutation.isPending}
        onConfirm={(reason) => {
          cancelMutation.mutate(reason ?? undefined, {
            onError: (error) => toast.error(error instanceof Error ? error.message : '予約を取り消せませんでした'),
          })
        }}
        onBack={() => setView('detail')}
      />
    )
  }

  const copyReservationNumber = async () => {
    if (!reservation.reservation_number) return
    try {
      await navigator.clipboard.writeText(reservation.reservation_number)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('コピーできませんでした')
    }
  }

  // 一般公演の「公演成立まで あと N 人」
  const seat = !isPrivateEvent && reservation.schedule_events && !isCancelled
    ? (() => {
      const current = reservation.schedule_events.current_participants || 0
      const max = reservation.schedule_events.max_participants || scenario?.player_count_max || 0
      const min = scenario?.player_count_min || 1
      const label = current >= max ? '満席' : current >= min ? '公演成立' : `公演成立まで あと${min - current}人`
      return { current, max, label, ratio: max > 0 ? Math.min(1, current / max) : 0 }
    })()
    : null

  const heroSub = isPendingPrivate
    ? null
    : isCancelled ? null
      : [isPrivateEvent ? '貸切' : null, perf.date ? countdownLabel(perf.date) : null].filter(Boolean).join('・')
  const heroPlace = [store?.name, isPrivateEvent && !isPendingPrivate ? `${reservation.participant_count}人` : null].filter(Boolean).join('・')
  const candidates: any[] = reservation.candidate_datetimes?.candidates ?? []
  const requestedStores: any[] = reservation.candidate_datetimes?.requestedStores ?? []
  const shownNotices = allNoticesOpen ? notices : notices.slice(0, 3)
  const groupPath = reservation.private_group_id ? `/group/manage/${reservation.private_group_id}` : null

  return (
    <div className={cn('min-h-screen mypage-shell', DETAIL_PAGE_BG)} data-testid="reservation-detail">
      <PageBar title="予約詳細" onBack={backToMyPage} />

      <div className="mx-auto max-w-lg">
        {/* 黒地の帯: 状態・残り日数・作品名・日時・会場・成立までの人数 */}
        <div className="bg-[#0d0d0d] px-4 py-5 text-white" data-testid="reservation-hero">
          <div className="flex items-center gap-2">
            <span className={cn('px-2 py-1 text-xs font-bold', isCancelled ? 'bg-white/20 text-white' : 'bg-white text-black')} data-testid="reservation-status">{statusLabel}</span>
            {heroSub && <span className="text-sm text-white/70">{heroSub}</span>}
          </div>
          <h1 className="mt-3 text-2xl font-bold leading-snug">{title}</h1>
          {isPendingPrivate ? (
            <>
              <p className="mt-2 text-sm text-white/80">
                候補日の中から、店舗が日時と会場を決めてお知らせします。{getCustomerPrivateBookingStatusDescription(reservation.status)}
              </p>
              <ol className="mt-4 grid grid-cols-3 gap-2 text-center" aria-label="申込の進み具合">
                {[
                  { label: '申込', sub: formatJstDateTime(reservation.created_at), done: true },
                  { label: '店舗が確認', sub: '確認中', done: false, current: true },
                  { label: '日程が決定', sub: 'メールでお知らせ', done: false },
                ].map(step => (
                  <li key={step.label}>
                    <div className={cn('h-1', step.done || step.current ? 'bg-white' : 'bg-white/25')} />
                    <p className="mt-2 text-sm font-bold">{step.label}</p>
                    <p className="text-xs text-white/60">{step.sub}</p>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <>
              {perf.date && (
                <p className="mt-3 text-3xl font-bold tracking-wide">
                  {formatJstMonthDay(perf.date, true)}{perf.time ? ` ${perf.time.slice(0, 5)}` : ''}
                  {perf.time && <span className="ml-1 text-base font-normal">開演</span>}
                </p>
              )}
              {heroPlace && <p className="mt-1 text-sm text-white/80">{heroPlace}</p>}
              {seat && (
                <div className="mt-4" data-testid="reservation-seat-progress">
                  <div className="flex justify-between text-sm">
                    <span>{seat.label}</span>
                    <span className="text-white/70">{seat.current} / {seat.max}人</span>
                  </div>
                  <div className="mt-2 h-1.5 bg-white/25">
                    <div className="h-full bg-white" style={{ width: `${seat.ratio * 100}%` }} />
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* カレンダー・地図・友だちを誘う（確定した、まだ終わっていない予約だけ） */}
        {isUpcomingConfirmed && (
          <div className="grid grid-cols-3 gap-2 bg-[#f4f4f2] px-4 py-4" data-testid="reservation-schedule-actions">
            {calendarEvent ? <AddToCalendarButton event={calendarEvent} tile /> : <span />}
            {mapSearchUrl(store?.address) ? <OpenMapButton address={store?.address} tile /> : <span />}
            {isPrivateEvent ? (
              groupPath ? (
                <Link to={groupPath} className={ACTION_TILE}>
                  <Users className="h-5 w-5" aria-hidden="true" />メンバーに送る
                </Link>
              ) : <span />
            ) : scenario ? (
              <InviteShareButton
                scenarioTitle={scenario.title} scenarioId={scenario.id} scenarioSlug={scenario.slug}
                eventDate={reservation.schedule_events?.date ? formatJstMonthDay(reservation.schedule_events.date, true) : undefined}
                eventTime={reservation.schedule_events?.start_time || undefined}
                storeName={store?.name} organizationSlug={organization?.slug} reservationId={reservation.id}
                eventId={reservation.schedule_event_id ?? undefined}
                renderTrigger={(open) => (
                  <button type="button" className={ACTION_TILE} onClick={open}>
                    <MessageCircle className="h-5 w-5" aria-hidden="true" />友だちを誘う
                  </button>
                )}
              />
            ) : <span />}
          </div>
        )}

        <div className="space-y-2 pt-2">
          {/* 会場 */}
          {!isPendingPrivate && store && (
            <DetailSection title="会場" testId="reservation-venue">
              <p className="text-base font-bold">{store.name}</p>
              {store.address && <p className="mt-1 text-sm text-muted-foreground">{store.address}</p>}
              {store.access_info && <p className="mt-0.5 text-sm text-muted-foreground">{store.access_info}</p>}
            </DetailSection>
          )}

          {/* 候補日（貸切の申込中） */}
          {isPendingPrivate && candidates.length > 0 && (
            <DetailSection title={`候補日（${candidates.length}つ）`} testId="reservation-candidates">
              <DetailRows>
                {candidates.map((candidate, index) => (
                  <DetailRow key={index} label={`第${candidate.order || index + 1}希望`}>
                    {formatJstMonthDay(candidate.date, true)} {candidateTimeSlotFromDb(candidate.timeSlot)} {candidate.startTime}〜
                  </DetailRow>
                ))}
              </DetailRows>
            </DetailSection>
          )}

          {/* 予約の内容 / 申込の内容 */}
          <DetailSection title={isPendingPrivate ? '申込の内容' : '予約の内容'} testId="reservation-info">
            <DetailRows>
              {!isPendingPrivate && (
                <DetailRow label="作品">
                  {scenarioPath
                    ? <Link to={scenarioPath} className="underline underline-offset-4">{title} ›</Link>
                    : title}
                </DetailRow>
              )}
              {isPendingPrivate && requestedStores.length > 0 && (
                <DetailRow label="希望店舗">{requestedStores.map(s => s.storeName).filter(Boolean).join('・')}</DetailRow>
              )}
              {reservation.reservation_number && (
                <DetailRow label="予約番号">
                  <span className="font-mono">{reservation.reservation_number}</span>
                  <button type="button" className="ml-2 underline underline-offset-4" onClick={copyReservationNumber}>{copied ? 'コピーしました' : 'コピー'}</button>
                </DetailRow>
              )}
              <DetailRow label="人数">
                {reservation.participant_count}人
                {canEdit && !isPrivateEvent && (
                  <button type="button" className="ml-2 underline underline-offset-4" onClick={openCountView} aria-label="参加人数を変更">変更</button>
                )}
              </DetailRow>
              {!isPendingPrivate && (isPrivateEvent ? (
                <DetailRow label="料金">
                  {reservation.unit_price ? `1人 ${yen(reservation.unit_price)}・` : ''}合計 {yen(reservation.final_price || 0)}
                </DetailRow>
              ) : (
                <DetailRow label="料金" testId="reservation-price">
                  <span data-testid="reservation-total">{yen(price.total)}</span>
                  {price.discount > 0 && <span className="text-sm">（クーポン <span data-testid="reservation-discount">−{yen(price.discount)}</span>）</span>}
                  <span className="block text-xs text-muted-foreground" data-testid="reservation-price-breakdown">
                    {yen(price.unitPrice)} × {price.participantCount}人（税込）
                  </span>
                </DetailRow>
              ))}
              {!isPendingPrivate && <DetailRow label="お支払い">{paymentLabel}</DetailRow>}
              {isPrivateEvent && groupPath && !isPendingPrivate && (
                <DetailRow label="グループ"><Link to={groupPath} className="underline underline-offset-4">グループを開く ›</Link></DetailRow>
              )}
              {reservation.notes && (
                <DetailRow label="店舗への連絡"><span className="whitespace-pre-wrap text-left">{reservation.notes}</span></DetailRow>
              )}
              <DetailRow label={isPendingPrivate ? '申込日時' : '予約日'}>
                {isPendingPrivate ? formatJstDateTime(reservation.created_at) : formatJstMonthDay(reservation.created_at, true)}
              </DetailRow>
            </DetailRows>
          </DetailSection>

          {/* 一緒に遊ぶ人（貸切の申込中） */}
          {isPendingPrivate && groupPath && (
            <DetailSection title="一緒に遊ぶ人">
              <p className="mb-3 text-sm text-muted-foreground">日程が決まったら、日時・店舗・地図をグループでまとめてお知らせします。</p>
              <Link to={groupPath} className={SECONDARY_BUTTON}>グループを開く</Link>
            </DetailSection>
          )}

          {/* 当日の注意（組織の予約注意事項） */}
          {!isPendingPrivate && !isCancelled && notices.length > 0 && (
            <DetailSection title="当日の注意" testId="reservation-notices">
              <ul className="space-y-1.5 pl-4 text-sm">
                {shownNotices.map(notice => <li key={notice.id} className="list-disc">{notice.content}</li>)}
              </ul>
              {notices.length > 3 && (
                <button type="button" className="mt-3 text-sm underline underline-offset-4" onClick={() => setAllNoticesOpen(open => !open)}>
                  {allNoticesOpen ? '閉じる' : '注意事項をすべて見る'}
                </button>
              )}
            </DetailSection>
          )}

          {/* 変更・キャンセル */}
          {reservation.status === 'confirmed' && (
            <DetailSection title="変更・キャンセル" testId="reservation-cancel-section">
              {canCancel && freeCancelDeadlineLabel && (
                <p className="bg-white px-3 py-3 text-base outline outline-1 outline-gray-200" data-testid="reservation-free-cancel-deadline">
                  <span className="font-bold">{freeCancelDeadlineLabel} まで</span>なら無料で取り消せます
                </p>
              )}
              {cancelBlockedReason && <p className="text-sm text-red-700">{cancelBlockedReason}</p>}
              {canEdit && (
                <>
                  {canDecrease && decreaseDeadlineLabel && (
                    <p className="mt-3 text-sm text-muted-foreground">人数を減らせるのは {decreaseDeadlineLabel} までです</p>
                  )}
                  <button type="button" className="mt-2 text-sm underline underline-offset-4" onClick={openCountView} data-testid="reservation-change-count">人数を変える ›</button>
                </>
              )}
              <div className={cn('mt-4 grid gap-2', canCancel ? 'grid-cols-2' : 'grid-cols-1')}>
                <button type="button" className={SECONDARY_BUTTON} onClick={() => setInquiryOpen(true)} data-testid="reservation-contact-store">店舗に問い合わせる</button>
                {canCancel && (
                  <button type="button" className={SECONDARY_BUTTON} onClick={openCancelView} data-testid="reservation-cancel-open">予約をキャンセル</button>
                )}
              </div>
            </DetailSection>
          )}

          {/* 変更・取り下げ（貸切の申込中） */}
          {isPendingPrivate && (
            <DetailSection title="変更・取り下げ">
              <p className="mb-3 text-sm text-muted-foreground">日程が決まる前なら、無料で取り下げられます。</p>
              <div className="space-y-2">
                <button type="button" className={SECONDARY_BUTTON} onClick={() => setInquiryOpen(true)} data-testid="reservation-contact-store">店舗に問い合わせる</button>
                {/* グループを残すか閉じるかを選ぶ（貸切カードの「操作」と同じダイアログ。2026-10-20 社長決定） */}
                <PrivateRequestWithdrawSection
                  reservationId={reservation.id}
                  groupId={reservation.private_group_id ?? null}
                  onDone={() => navigate('/mypage?sub=private')}
                />
              </div>
            </DetailSection>
          )}

          <div className="h-6" />
        </div>
      </div>

      <PrivateGroupInquiryDialog
        open={inquiryOpen}
        onOpenChange={setInquiryOpen}
        kind={isPrivateEvent ? 'private' : 'booking'}
        info={{
          organizationId: reservation.organization_id ?? null,
          reservationNumber: reservation.reservation_number ?? null,
          title,
          statusLabel,
          inviteCode: null,
          datetimeLabel: datetimeShort ? `${datetimeShort} 開演` : null,
          storeName: store?.name ?? null,
        }}
        replyEmail={user?.email || reservation.customer_email || ''}
        replyName={reservation.customer_name || ''}
      />
    </div>
  )
}
