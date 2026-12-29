import { fetchScenarioTimingFromDb } from '@/lib/privateBookingScenarioTime'
import { addJstDays } from '@/utils/jstDate'
import { checkTimeOverlapWithPreparation } from '@/utils/eventOperationUtils'
import { notificationOutcome } from '@/lib/notificationResult'
import { useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { bookingConfirmationReadApi } from '@/lib/api/bookingConfirmationReadApi'
import { privateGroupRpcApi } from '@/lib/api/privateGroupRpcApi'
import { privateBookingSlotReadApi } from '@/lib/api/scheduleHookReadApi'
import { privateBookingRequestReadApi } from '@/lib/api/privateBookingRequestReadApi'
import { resolveOrgIdFromPageContext } from '@/lib/organization'

// ページの組織コンテキスト（URLスラッグ / ?org=）を最優先で解決する。
// ログインユーザーの所属組織を優先すると、組織スタッフが他組織のページから
// 申し込んだ際に自組織へ紐づいてしまうため必ずこちらを使う。
const resolveOrgId = resolveOrgIdFromPageContext
import { logger } from '@/utils/logger'
import { hasNonEmptyCustomerPhone, MSG_CUSTOMER_PHONE_REQUIRED_FOR_BOOKING } from '@/lib/customerPhonePolicy'
import type { TimeSlot } from '../types'
import type { RpcCreatePrivateBookingRequestParams } from '@/lib/rpcTypes'
import {
  formatBlockedCandidateLabel,
  getPrivateBookingCandidateBlockedState,
  type PrivateBookingBlockedSlotRow,
} from '@/lib/privateBookingBlockedSlotAvailability'
import { timeStrToMinutes } from '@/lib/privateBookingSlotAvailability'
import type { RpcGetPublicPrivateBookingAvailabilityParams } from '@/lib/rpcTypes'
import { upsertOwnCustomer } from '@/lib/api/customerApi'
import { privateBookingErrorText } from '@/lib/privateBookingErrors'


interface UsePrivateBookingSubmitProps {
  scenarioTitle: string
  scenarioId: string
  participationFee: number
  maxParticipants: number
  selectedTimeSlots: Array<{date: string, slot: TimeSlot}>
  selectedStoreIds: string[]
  stores: any[]
  userId?: string
  groupId?: string
}

/**
 * 貸切予約送信処理フック
 */
export function usePrivateBookingSubmit(props: UsePrivateBookingSubmitProps) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)
  const [confirmationEmailAccepted, setConfirmationEmailAccepted] = useState(false)
  // 同じ画面からの送信は 1 つずつ（描画を待たずに止める。点検 F09）。一度成功したら同じ画面から 2 件目を作らない
  const inFlight = useRef(false)
  const succeeded = useRef(false)
  // 申込の予約番号。同じ内容の再試行では同じ番号を使い、前の申込が保存済みかをこの番号で見分ける。
  // 内容（候補・店舗・連絡先・人数・メモ・グループ）を変えたら別の番号にする（変更前の保存を変更後の成功と取り違えない。点検 F09）
  const operation = useRef<{ fingerprint: string; reservationNumber: string } | null>(null)

  /**
   * 貸切予約リクエストを送信
   */
  const handleSubmit = async (
    customerName: string,
    customerEmail: string,
    customerPhone: string,
    notes: string,
    customerNickname?: string,
    groupIdOverride?: string
  ) => {
    // groupIdOverride が渡された場合はそちらを優先（送信時に作成されたグループID）
    const effectiveGroupId = groupIdOverride || props.groupId
    if (!props.userId) {
      throw new Error('ログインが必要です')
    }

    if (!hasNonEmptyCustomerPhone(customerPhone)) {
      throw new Error(MSG_CUSTOMER_PHONE_REQUIRED_FOR_BOOKING)
    }

    if (inFlight.current || succeeded.current) return
    inFlight.current = true
    setIsSubmitting(true)

    try {
      // 顧客レコードを取得または作成
      // platform customers は organization_id = NULL なので user_id のみで検索
      let customerId: string | null = null
      const organizationId = await resolveOrgId()
      if (!organizationId) throw new Error('組織情報が取得できません')

      if (props.selectedTimeSlots.length === 0) {
        throw new Error('候補日時を選択してください')
      }
      if (props.selectedStoreIds.length === 0) {
        throw new Error('希望店舗を1店舗以上選択してください')
      }
      const invalidDate = props.selectedTimeSlots.find(
        (slot) => !slot.date || !slot.date.match(/^\d{4}-\d{2}-\d{2}$/)
      )
      if (invalidDate) {
        logger.error('無効な日付形式:', invalidDate.date)
        throw new Error('日付が正しく設定されていません。最初からやり直してください。')
      }

      // 送信直前に募集停止と公演競合を再取得する。画面を開いた後の変更を古い状態で通さない。
      const sortedDates = props.selectedTimeSlots.map((slot) => slot.date).sort()
      const availabilityParams: RpcGetPublicPrivateBookingAvailabilityParams = {
        p_organization_id: organizationId,
        p_store_ids: props.selectedStoreIds,
        p_start_date: sortedDates[0],
        p_end_date: sortedDates[sortedDates.length - 1],
      }
      const scenarioTiming = await fetchScenarioTimingFromDb(supabase, { organizationId, scenarioLookupId: props.scenarioId })
      const [blockedResult, eventsResult] = await Promise.all([
        privateBookingSlotReadApi.getPublicAvailability(availabilityParams),
        privateBookingRequestReadApi.listAvailabilityEvents(organizationId, props.selectedStoreIds, addJstDays(sortedDates[0], -2), addJstDays(sortedDates[sortedDates.length - 1], 2)),
      ])
      if (blockedResult.error) throw blockedResult.error
      if (eventsResult.error) throw eventsResult.error

      const latestBlockedRows = (blockedResult.data || []) as PrivateBookingBlockedSlotRow[]
      const latestEvents = eventsResult.data || []
      const unavailableCandidates = props.selectedTimeSlots.flatMap((candidate) => {
        const blockedState = getPrivateBookingCandidateBlockedState(
          { date: candidate.date, timeSlot: candidate.slot.label },
          props.selectedStoreIds,
          latestBlockedRows
        )
        const viableStoreIds = blockedState.availableStoreIds.filter((storeId) => {
          const start = timeStrToMinutes(candidate.slot.startTime)
          const end = timeStrToMinutes(candidate.slot.endTime)
          if (start == null || end == null) return false
          return !latestEvents.some((event) => {
            if (event.store_id !== storeId) return false
            const eventStart = timeStrToMinutes(event.start_time)
            const eventEnd = timeStrToMinutes(event.end_time)
            if (eventStart == null || eventEnd == null) return true
            return checkTimeOverlapWithPreparation(event.start_time, event.end_time, candidate.slot.startTime, candidate.slot.endTime, scenarioTiming.preparation_minutes_by_event?.[event.id] ?? 60, scenarioTiming.preparation_minutes_by_store?.[storeId] ?? 60, event.date, candidate.date, scenarioTiming.cleanup_minutes_by_event?.[event.id] ?? 0, scenarioTiming.cleanup_minutes_by_store?.[storeId] ?? 0).overlap
          })
        })
        if (viableStoreIds.length > 0) return []
        const targetStoreIds = blockedState.allStoresBlocked
          ? blockedState.blockedStoreIds
          : props.selectedStoreIds
        const storeNames = targetStoreIds.map((storeId) => {
          const store = props.stores.find((item) => item.id === storeId)
          return store?.short_name || store?.name || storeId
        })
        return [{
          label: formatBlockedCandidateLabel(
            { date: candidate.date, timeSlot: candidate.slot.label },
            storeNames
          ),
          reason: blockedState.allStoresBlocked ? 'blocked' : 'conflict',
        }]
      })
      if (unavailableCandidates.length > 0) {
        const details = unavailableCandidates.map((candidate) => candidate.label).join('、')
        const hasBlocked = unavailableCandidates.some((candidate) => candidate.reason === 'blocked')
        throw new Error(
          hasBlocked
            ? `${details} は現在受付停止中です。日時または希望店舗を再選択してください。`
            : `${details} は既存公演と競合しています。日時または希望店舗を再選択してください。`
        )
      }

      try {
        customerId = await upsertOwnCustomer({
          userId: props.userId, name: customerName, nickname: customerNickname || null,
          phone: customerPhone, email: customerEmail, organizationId: null,
        })
      } catch (error) {
        logger.error('顧客レコードの作成/更新エラー:', error)
      }

      if (!customerId) {
        throw new Error('顧客情報の取得に失敗しました。もう一度お試しください。')
      }

      const { data: phoneRow, error: phoneVerifyError } = await bookingConfirmationReadApi.findOwnCustomerPhone(customerId, props.userId)
      if (phoneVerifyError || !hasNonEmptyCustomerPhone(phoneRow?.phone)) {
        throw new Error(MSG_CUSTOMER_PHONE_REQUIRED_FOR_BOOKING)
      }

      const firstSlot = props.selectedTimeSlots[0]
      
      // 親予約番号を生成（全候補で共通）(YYMMDD-XXXX形式: 11桁)。同じ内容の再試行では同じ番号（点検 F09）
      const fingerprint = JSON.stringify([props.scenarioId, effectiveGroupId ?? null, customerId, customerName, customerEmail, customerPhone, notes || null, props.maxParticipants,
        props.selectedTimeSlots.map((slot) => [slot.date, slot.slot.label, slot.slot.startTime, slot.slot.endTime]), props.selectedStoreIds])
      if (operation.current?.fingerprint !== fingerprint) {
        const now = new Date()
        const dateStr = now.toISOString().slice(2, 10).replace(/-/g, '')
        const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase()
        operation.current = { fingerprint, reservationNumber: `${dateStr}-${randomStr}` }
      }
      const baseReservationNumber = operation.current.reservationNumber
      
      // 候補日時をJSONB形式で準備
      const candidateDatetimes = {
        candidates: props.selectedTimeSlots.map((slot, index) => ({
          order: index + 1,
          date: slot.date,
          timeSlot: slot.slot.label,
          startTime: slot.slot.startTime,
          endTime: slot.slot.endTime,
          status: 'pending'
        })),
        requestedStores: props.selectedStoreIds.map(id => {
          const store = props.stores.find(s => s.id === id)
          return {
            storeId: id,
            storeName: store?.name || '',
            storeShortName: store?.short_name || ''
          }
        })
      }
      
      // パラメータをログに出力
      logger.log('[貸切リクエスト] RPCパラメータ:', {
        p_scenario_id: props.scenarioId,
        p_customer_id: customerId,
        p_participant_count: props.maxParticipants,
        p_candidate_datetimes: candidateDatetimes,
        p_private_group_id: effectiveGroupId || null
      })
      
      // RPC経由で貸切予約を作成（サーバー側でバリデーション・料金計算を強制）
      const createPrivateParams: RpcCreatePrivateBookingRequestParams = {
        p_scenario_id: props.scenarioId,
        p_customer_id: customerId,
        p_customer_name: customerName,
        p_customer_email: customerEmail,
        p_customer_phone: customerPhone,
        p_participant_count: props.maxParticipants,
        p_candidate_datetimes: candidateDatetimes,
        p_notes: notes || null,
        p_reservation_number: baseReservationNumber,
        p_private_group_id: effectiveGroupId || null,
      }
      let { data: reservationId, error: rpcError } = await privateGroupRpcApi.createBookingRequestWithNotice(createPrivateParams)
        .then((r) => r, (thrown) => ({ data: null, error: thrown }))
      // 前の送信が保存済みで応答だけ届かなかった再試行は、DB が同じグループへの 2 件目を断る（既存の保護）。
      // 同じ内容の予約番号の申込（自分の予約・そのグループ・取消でない）が保存済みなら、それを成功として扱う。
      // 内容を変えた再送は番号が違うので成功扱いせず、DB の断りをそのまま出す（他の申込・変更前の申込は使わない。点検 F09）
      if (rpcError && effectiveGroupId) {
        const { data: existing } = await privateBookingRequestReadApi.findOwnGroupReservation(baseReservationNumber, effectiveGroupId, customerId, organizationId)
          .then((r) => r, () => ({ data: null }))
        if (existing && existing.private_group_id === effectiveGroupId && existing.reservation_number === baseReservationNumber
          && existing.customer_id === customerId && existing.organization_id === organizationId && existing.status !== 'cancelled') {
          logger.log('[貸切リクエスト] 保存済みの申込を確認（応答が届かなかった送信の再試行）', { reservationId: existing.id })
          reservationId = existing.id
          rpcError = null
        }
      }
      
      if (rpcError) {
        logger.error('[貸切リクエスト] RPC エラー詳細:', {
          code: rpcError.code,
          message: rpcError.message,
          details: rpcError.details,
          hint: rpcError.hint
        })
        logger.error('貸切リクエストエラー:', rpcError)
        throw new Error(privateBookingErrorText(rpcError, '貸切リクエストの送信に失敗しました。もう一度お試しください。'))
      }

      // 予約IDを取得（RPC戻り値からの取得）
      const parentReservationId = reservationId as string
      logger.log('[貸切リクエスト] RPC成功', { reservationId: parentReservationId, effectiveGroupId })

      // GM確認レコードはRPC関数内で作成済み

      // 貸切申し込み完了メールを送信
      logger.log('[貸切リクエスト] メール送信チェック', { parentReservationId, customerEmail })
      if (parentReservationId && customerEmail) {
        logger.log('[貸切リクエスト] メール送信開始')
        try {
          const candidateDates = candidateDatetimes.candidates.map(c => ({
            date: c.date,
            timeSlot: c.timeSlot,
            startTime: c.startTime,
            endTime: c.endTime
          }))

          const orgId = await resolveOrgId()
          logger.log('[貸切リクエスト] メール送信 invoke開始', { orgId, reservationId: parentReservationId })
          const { error: emailError, data: emailData } = await supabase.functions.invoke('send-private-booking-request-confirmation', {
            body: {
              organizationId: orgId,
              reservationId: parentReservationId,
              customerEmail,
              customerName,
              scenarioTitle: props.scenarioTitle,
              reservationNumber: baseReservationNumber,
              candidateDates,
              requestedStores: candidateDatetimes.requestedStores,
              participantCount: props.maxParticipants,
              estimatedPrice: props.participationFee * props.maxParticipants,
              notes: notes || undefined
            }
          })

          logger.log('[貸切リクエスト] メール送信 invoke完了', { emailError, emailData })
          if (notificationOutcome({ data: emailData, error: emailError }).status !== 'accepted' || emailData?.email_sent === false) {
            logger.error('貸切申し込み完了メール送信エラー:', emailError)
            logger.error('[貸切リクエスト] メール送信エラー:', emailError)
          } else {
            setConfirmationEmailAccepted(true)
            logger.log('貸切申し込み完了メールを送信しました')
            logger.log('[貸切リクエスト] メール送信成功')
          }
        } catch (emailError) {
          logger.error('貸切申し込み完了メール送信エラー:', emailError)
          // メール送信エラーは予約処理の失敗とはしない
        }
      }

      // Discord通知はSupabase Webhookで自動送信されるため、ここでは呼び出さない
      // （reservationsテーブルへのINSERT時にnotify-private-booking-discordが発火）

      succeeded.current = true
      setSuccess(true)
      
    } catch (error) {
      logger.error('貸切リクエスト処理エラー:', error)
      throw error
    } finally {
      inFlight.current = false
      setIsSubmitting(false)
    }
  }

  return {
    isSubmitting,
    success,
    confirmationEmailAccepted,
    handleSubmit
  }
}
