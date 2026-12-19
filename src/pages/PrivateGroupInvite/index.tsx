import { usePrivateGroupMemberRestore } from '@/hooks/usePrivateGroupMemberRestore'
import { privateGroupMemberAction, getPrivateGroupGuestToken, clearPrivateGroupGuestToken, guestStorage, markGuestJoined, hasGuestJoined, clearGuestJoined } from '@/lib/privateGroupGuestSession'
import { useState, useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { GroupChat } from '@/pages/PrivateGroupManage/components/GroupChat'
import { useAuth } from '@/contexts/AuthContext'
import { usePrivateGroup } from '@/hooks/usePrivateGroup'
import { usePrivateGroupByInviteCode } from '@/hooks/usePrivateGroupByInviteCode'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { customerLookupReadApi } from '@/lib/api/customerHookReadApi'
import { privateGroupRpcApi } from '@/lib/api/privateGroupRpcApi'
import { privateGroupPageReadApi } from '@/lib/api/privateGroupPageReadApi'
import { logger } from '@/utils/logger'
import type { DateResponse } from '@/types'
import { knownCustomHoliday, useCustomHolidays } from '@/hooks/useCustomHolidays'
import { memberInvitationCap } from '@/lib/privateGroupPlayerCap'
import { GroupChatSheets } from './components/GroupChatSheets'
import { GroupInviteView } from './components/GroupInviteView'
import { SurveyScreen } from './components/SurveyScreen'
import { canMutateScheduleBeforeStoreReply as canMutateScheduleRule, privateGroupProgress } from '@/components/patterns/privateGroup/privateGroupScheduleRules'
import { InviteCancelledScreen, InviteJoinSuccessScreen, InviteLoadingScreen, InviteNotFoundScreen, type PinMailStatus } from './components/InviteStatusScreens'
import { getJstParts } from '@/utils/jstDate'
import { getErrorMessage } from '@/lib/errorFields'
import { BookingRequestSheet } from './groupPage/booking/BookingRequestSheet'
import { usePreferredStoreEditor } from './usePreferredStoreEditor'
import { authenticateGroupGuestByPin } from './pinAuth'
import { useGroupBookingActions } from './useGroupBookingActions'
import { BookingSummaryBox } from './components/BookingSummaryBox'
import { HandoverScreen } from './components/HandoverScreen'
import { CastingSheetRoute } from './groupPage/casting/CastingScreen'
import { isCastingSheet } from './groupPage/casting/castingModel'
import { usePrivateGroupMessages } from '@/hooks/usePrivateGroupMessages'
import { usePrivateGroupChatState } from '@/hooks/usePrivateGroupChatState'
import { GroupMemberScreen } from './groupPage/GroupMemberScreen'
import { parseGroupTab, type GroupTab } from './groupPage/groupPageModel'
import { markPromptPending } from '@/lib/webPushSupport'
import { useRequireCompleteProfile } from '@/hooks/useRequireCompleteProfile'
import { clearGuestDeviceStorage, guestSessionStorageKey, useGuestDeviceState, type GuestResponseValue } from './guestDeviceState'
import { groupInviteShareText } from '@/lib/shareTexts'
import { inviteGateScreen } from './inviteScreenGate'

interface Coupon {
  id: string
  name: string
  discount_amount: number
  expires_at: string | null
  status: string
}

type ResponseValue = GuestResponseValue

const GROUP_RECONNECTING_TEXT = '接続を確認しています。再試行します'
const GROUP_RECONNECTING_TOAST_ID = 'private-group-reconnecting'

export function PrivateGroupInvite() {
  const navigate = useNavigate()
  const location = useLocation()

  // URLから招待コードを抽出: /group/invite/{code}
  const code = useMemo(() => {
    const segments = location.pathname.split('/').filter(Boolean)
    if (segments[0] === 'group' && segments[1] === 'invite' && segments[2]) {
      return segments[2]
    }
    return null
  }, [location.pathname])

  const { user } = useAuth()
  const requireCompleteProfile = useRequireCompleteProfile()
  const queryClient = useQueryClient()
  const [existingMemberId, setExistingMemberId] = useState<string | null>(null)
  const { group, loading: groupLoading, error: groupError, reconnecting: groupReconnecting, refetch, linkedReservationStatus, linkedReservation, handover } = usePrivateGroupByInviteCode(code || null, existingMemberId)
  // 一時的な通信失敗では画面を切り替えず（開いているシートの入力を残す）、控えめに知らせて次の定期取得で読み直す（Codex 点検 不具合 3）
  useEffect(() => {
    if (!groupReconnecting) return
    toast.message(GROUP_RECONNECTING_TEXT, { id: GROUP_RECONNECTING_TOAST_ID, duration: Infinity })
    return () => { toast.dismiss(GROUP_RECONNECTING_TOAST_ID) }
  }, [groupReconnecting])
  const { joinGroup, submitDateResponses, leaveGroup, loading: actionLoading } = usePrivateGroup()
  // group が宣言された後で呼ぶ（organization_id を参照するため）
  // 料金用。独自休日を読み込み中・読み込めなかったときは null（平日の候補の料金を出さない）
  const isCustomHoliday = knownCustomHoliday(useCustomHolidays({ organizationId: group?.organization_id }))

  /** 店舗承認後はチャットに「日程確定」が出ても、グループ行の status が未同期のことがあるため予約 status も見る */
  const isScheduleConfirmedUi = useMemo(
    () => Boolean(group && (group.status === 'confirmed' || linkedReservationStatus === 'confirmed')),
    [group, linkedReservationStatus]
  )

  const canMutateScheduleBeforeStoreReply = useMemo(() => canMutateScheduleRule(group, linkedReservationStatus), [group, linkedReservationStatus])


  // ゲスト由来の state（名前・メール・回答・PIN 入力）。退出時に reset でまとめて空にする（公開前検証 P2）
  const guestState = useGuestDeviceState()
  const {
    guestName, setGuestName, guestEmail, setGuestEmail, guestPhone,
    responses, setResponses, pinEmail, setPinEmail, pinCode, setPinCode,
    pinError, setPinError, generatedPin, setGeneratedPin, joinedAsNewMember, setJoinedAsNewMember,
  } = guestState
  const resetGuestState = guestState.reset
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  // ゲストの PIN メールの送信結果。invoke は失敗しても reject しないので error を見て切り替える（#1067 P2）
  const [pinMailStatus, setPinMailStatus] = useState<PinMailStatus>('sending')
  const { data: effectiveSurvey } = useQuery({
    queryKey: ['group-survey-settings', group?.id, existingMemberId],
    enabled: Boolean(group?.id && existingMemberId),
    queryFn: async () => {
      const { data, error } = await privateGroupMemberAction(group!.id, existingMemberId!, 'survey_read')
      if (error) throw error
      return data as { survey_enabled?: boolean; survey_url?: string }
    },
  })



  // クーポン関連
  const existingMember = group?.members?.find(member => member.status === 'joined' && (member.id === existingMemberId || member.user_id === user?.id))
  const [selectedCouponId, setSelectedCouponId] = useState<string | null>(null)
  const { data: coupons = [], isLoading: couponLoading } = useQuery({
    queryKey: ['private-group-invite', 'coupons', user?.id, group?.organization_id, existingMember?.coupon_id],
    enabled: !!user && !!group?.organization_id,
    queryFn: async (): Promise<Coupon[]> => {
      const { data: customers, error: lookupError } = await customerLookupReadApi.listIdsByUserId(user!.id)
      if (lookupError) throw lookupError
      if (!customers?.length) return []
      const results = await Promise.all(customers.map(customer => privateGroupPageReadApi.listActiveCouponsForGroup(customer.id, new Date().toISOString(), group!.organization_id, existingMember?.coupon_id)))
      const error = results.find(result => result.error)?.error
      if (error) throw error
      const couponData = results.flatMap(result => result.data ?? [])
      return (couponData || []).map((cc: any) => ({ id: cc.id, name: cc.coupon_campaigns?.name || 'クーポン', discount_amount: cc.coupon_campaigns?.discount_amount || 0, expires_at: cc.expires_at, status: cc.status }))
    },
  })

  // PIN認証関連

  // URLパラメータでシート・タブ状態を管理（ブラウザバックで閉じる）
  const [searchParams, setSearchParams] = useSearchParams()
  const activeSheet = searchParams.get('sheet')
  // 旧い ?sheet=invite（メンバー招待シート）はメンバータブで受ける
  const tabParam = activeSheet === 'invite' ? 'members' : parseGroupTab(searchParams.get('tab'))

  const showPinAuth = activeSheet === 'pin'
  const showSettingsSheet = activeSheet === 'settings'
  const showStoreEditSheet = activeSheet === 'store-edit'

  // シートを開く（ブラウザ履歴に追加 → バックで閉じられる）
  const openSheet = (name: string, extra: Record<string, string> = {}) => setSearchParams(prev => {
    const next = new URLSearchParams(prev)
    next.set('sheet', name)
    Object.entries(extra).forEach(([key, value]) => next.set(key, value))
    return next
  })

  // シートを閉じる：ユーザー操作（×・キャンセル）→ navigate(-1) でバック相当
  const closeSheet = () => setSearchParams(prev => {
    const next = new URLSearchParams(prev)
    next.delete('sheet'); next.delete('request')
    return next
  }, { replace: true })

  // シートを閉じる：処理完了後 → 履歴を置き換えてモーダルに戻れないようにする
  const closeSheetReplace = () => setSearchParams(prev => {
    const next = new URLSearchParams(prev)
    next.delete('sheet'); next.delete('request')
    return next
  }, { replace: true })

  // タブ切り替え（履歴は積まず replace）。旧い招待シートの ?sheet=invite はタブに置き換える
  const setActiveTab = (tab: GroupTab | 'survey') => setSearchParams(prev => {
    const next = new URLSearchParams(prev)
    next.set('tab', tab)
    if (next.get('sheet') === 'invite') next.delete('sheet')
    return next
  }, { replace: true })

  // 概要タブの「配役」欄へ（?tab=overview#casting。配役の操作はチャットではなくそこで行う）
  const goToCasting = () => {
    const next = new URLSearchParams(location.search)
    next.set('tab', 'overview')
    navigate({ search: `?${next.toString()}`, hash: 'casting' }, { replace: true })
    window.setTimeout(() => document.getElementById('casting')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  // 主催者向け機能
  const [copied, setCopied] = useState(false)


  // 希望店舗関連
  const { data: preferredStoreNames = [] } = useQuery({
    queryKey: ['private-group-invite', 'preferred-stores', group?.preferred_store_ids],
    enabled: !!(group?.preferred_store_ids?.length),
    queryFn: async () => {
      const { data, error } = await privateGroupPageReadApi.listStoresByIds(group!.preferred_store_ids!)
      if (error) throw error
      return data || []
    },
  })

  // 希望店舗の編集
  const { prepareStoreEdit, allStores, isFilteredByScenario, loadingStoresForEdit, selectedStoreIds, setSelectedStoreIds, savingStores, handleSavePreferredStores, openStoreEditSheet } = usePreferredStoreEditor({ group, canMutateScheduleBeforeStoreReply, openSheet, closeSheetReplace, refetch })

  // UUID alone is not proof. Validate the saved token before restoring guest controls.
  useEffect(() => {
    if (!code || user || !group?.id) return
    let cancelled = false
    const storageKey = guestSessionStorageKey(code)
    const saved = guestStorage.getItem(storageKey)
    if (!saved) return
    void (async () => {
      try {
        const session = JSON.parse(saved)
        if (!session.memberId || !getPrivateGroupGuestToken(group.id)) return
        const { error } = await privateGroupMemberAction(group.id, session.memberId, 'validate')
        if (cancelled) return
        if (error) {
          if (error.code === '42501') {
            guestStorage.removeItem(storageKey)
            clearPrivateGroupGuestToken(group.id)
            setExistingMemberId(null)
          }
          return
        }
        setExistingMemberId(session.memberId)
        setGuestName(session.guestName || '')
        setGuestEmail(session.guestEmail || '')
      } catch {
        if (!cancelled) guestStorage.removeItem(storageKey)
      }
    })()
    return () => { cancelled = true }
  }, [code, user, group?.id, setGuestName, setGuestEmail])

  useEffect(() => {
    const handleExpired = (event: Event) => {
      if (user || !code || (event as CustomEvent).detail?.groupId !== group?.id) return
      guestStorage.removeItem(guestSessionStorageKey(code))
      setExistingMemberId(null)
      resetGuestState()
      toast.error('本人確認の期限が切れました。メールアドレスとPINで入り直してください。')
    }
    window.addEventListener('private-group-auth-expired', handleExpired)
    return () => window.removeEventListener('private-group-auth-expired', handleExpired)
  }, [code, user, group?.id, resetGuestState])

  // ゲストセッションを保存
  const saveGuestSession = (memberId: string, name: string, email: string) => {
    if (!code) return
    markGuestJoined(code)
    const storageKey = guestSessionStorageKey(code)
    guestStorage.setItem(storageKey, JSON.stringify({
      memberId,
      guestName: name,
      guestEmail: email,
      savedAt: new Date().toISOString(),
    }))
  }

  // ゲストセッションをクリア（グループから抜けたとき。参加した印も消す）
  const clearGuestSession = () => {
    if (!code) return
    signOutGuestDevice()
    clearGuestJoined(code)
  }

  // この端末から退出（グループには残る。次に開くと「PIN で入る」を大きく出す。点検 57）
  // 端末の保存に加え、画面に残った名前・メール・回答・PIN 入力・この人の取得結果も消す（公開前検証 P2）
  const signOutGuestDevice = () => {
    if (!code) return
    const previousMemberId = existingMemberId
    clearGuestDeviceStorage(code, group?.id)
    resetGuestState()
    setSelectedCouponId(null)
    setError(null)
    setSuccess(false)
    setExistingMemberId(null)
    if (previousMemberId) {
      queryClient.removeQueries({ predicate: query => query.queryKey.includes(previousMemberId) })
    }
  }

  // 4桁PINを生成
  const generatePin = () => {
    return String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000)
  }

  // PIN認証を実行
  const handlePinAuth = () => authenticateGroupGuestByPin({ group, pinEmail, pinCode, setPinError, setExistingMemberId, setGuestName, setGuestEmail, saveGuestSession, setResponses, closeSheetReplace })

  usePrivateGroupMemberRestore(group, code, user?.id, existingMemberId, existingMember => {
    setExistingMemberId(existingMember.id)
    setGuestName(existingMember.guest_name || '')
    const existingResponses: Record<string, ResponseValue> = {}
    existingMember.date_responses?.forEach(r => {
      existingResponses[r.candidate_date_id] = r.response
    })
    setResponses(existingResponses)
    setSelectedCouponId(existingMember.coupon_id || null)
  })

  // チャットのメッセージ（未読数の赤丸と GroupChat で共用。二重に読まない）
  const chatMessages = usePrivateGroupMessages(group?.id ?? '', existingMemberId, { enabled: Boolean(group?.id && existingMemberId) })
  // 既読・リアクション（段階 2。未読数と GroupChat で共用）と、⋮ から開く写真・ピン留めの一覧
  const chatState = usePrivateGroupChatState(group?.id ?? '', existingMemberId, { enabled: Boolean(group?.id && existingMemberId) })
  const [chatListSheet, setChatListSheet] = useState<'photos' | 'pins' | null>(null)

  // 料金計算
  const perPersonPrice = useMemo(() => {
    if (!group) return 0
    return (group as any).per_person_price || 0
  }, [group])

  const selectedCoupon = useMemo(() => {
    return coupons.find(c => c.id === selectedCouponId) || null
  }, [coupons, selectedCouponId])

  const discountAmount = selectedCouponId && selectedCouponId === existingMember?.coupon_id ? (existingMember.coupon_discount || 0) : 0
  const finalAmount = Math.max(0, perPersonPrice - discountAmount)

  // 進捗表示用の計算（早期リターンの前に配置してフック順序を維持）
  const joinedMembers = useMemo(() => {
    return group?.members?.filter(m => m.status === 'joined') || []
  }, [group?.members])

  /** 却下済みは日程調整の対象外（status 未設定は従来どおり有効） */
  const activeCandidateDates = useMemo(
    () => group?.candidate_dates?.filter(cd => cd.status !== 'rejected') ?? [],
    [group?.candidate_dates]
  )

  // "11月30日(月)" 形式（候補日サマリー表示用）
  const formatDateJaMd = (dateStr: string) => {
    const p = getJstParts(dateStr)
    return p ? `${Number(p.mo)}月${Number(p.d)}日(${p.weekday})` : ''
  }

  const handleSubmit = async (options?: { skipSuccessPage?: boolean }) => {
    setError(null)

    if (!group) {
      setError('グループ情報の取得に失敗しました')
      return
    }

    if (!user && !guestName) {
      setError('お名前を入力してください')
      return
    }

    // ゲスト新規参加時はメールアドレス必須
    if (!user && !existingMemberId && !guestEmail) {
      setError('再訪問時の認証に必要なため、メールアドレスを入力してください')
      return
    }

    // 候補日への回答は任意（後から回答可能）

    // ログイン中で新しく参加するときは、プロフィール登録が済んでいなければ先に登録へ（登録後はこの招待ページへ戻る。点検 9）
    if (user && !existingMemberId && !(await requireCompleteProfile(`${window.location.pathname}${window.location.search}`))) {
      return
    }

    try {
      let memberId = existingMemberId
      let newPin: string | null = null

      if (!memberId) {
        setJoinedAsNewMember(true)
        newPin = user ? null : generatePin()
        const member = await joinGroup({
          inviteCode: group.invite_code,
          pin: newPin || undefined,
          groupId: group.id,
          userId: user?.id,
          guestName: user ? undefined : guestName,
          guestEmail: user ? undefined : guestEmail || undefined,
          guestPhone: user ? undefined : guestPhone || undefined,
        })
        memberId = member.id
        // 会員は参加した直後にグループ画面で通知の案内を出す（段階 3）
        if (user) markPromptPending(group.id)
        
        // 新規参加後、existingMemberIdをセットして再度フォームを表示しないようにする
        setExistingMemberId(memberId)
        
        // ゲスト参加の場合、セッションを保存
        if (!user && guestEmail) {
          saveGuestSession(memberId, guestName, guestEmail)
        }
        
        // ゲスト参加の場合、PINを生成して保存・メール送信
        if (!user && guestEmail) {
          setGeneratedPin(newPin)
          
          // PINをメールで送信（ゲスト用専用Edge Function）
          const scenarioName = group.scenario_masters?.title || 'グループ'
          const inviteUrl = `${window.location.origin}/group/invite/${group.invite_code}`
          setPinMailStatus('sending')
          supabase.functions.invoke('send-guest-pin', {
            body: {
              groupId: group.id,
              memberId: memberId,
              guestToken: getPrivateGroupGuestToken(group.id),
              email: guestEmail,
              pin: newPin,
              scenarioName,
              inviteUrl,
              guestName: guestName || undefined,
            },
          }).then(({ data, error: pinMailError }) => {
            const failed = Boolean(pinMailError) || (data as { success?: boolean } | null)?.success === false
            if (failed) logger.error('PIN送信メールエラー:', pinMailError ?? data)
            setPinMailStatus(failed ? 'failed' : 'sent')
          }).catch(err => {
            logger.error('PIN送信メールエラー:', err)
            setPinMailStatus('failed')
          })
        }
      }

      const responseData = Object.entries(responses)
        .filter(([candidateId, response]) => response != null && group.candidate_dates?.some(date => date.id === candidateId && date.status !== 'rejected'))
        .map(([candidateDateId, response]) => ({
          candidateDateId,
          response: response as DateResponse,
        }))

      await submitDateResponses(group.id, memberId, responseData)

      // クーポン適用（ログインユーザーで選択済みの場合）
      if (user && selectedCouponId && perPersonPrice > 0) {
        const { data: couponResult, error: couponError } = await privateGroupRpcApi.applyCouponToMember({
          p_member_id: memberId,
          p_coupon_id: selectedCouponId,
        })
        if (couponError) {
          throw couponError
        }
        if ((couponResult as { pending?: boolean } | null)?.pending) toast.info('クーポンを選択しました。割引は日程確定後に利用条件を確認して適用します')
      } else if (user && !selectedCouponId && perPersonPrice > 0) {
        // クーポン未選択の場合、既存のクーポンを解除
        const { error: couponError } = await privateGroupRpcApi.removeCouponFromMember({
          p_member_id: memberId,
        })
        if (couponError) throw couponError
      }

      if (!options?.skipSuccessPage) {
        setSuccess(true)
      }
      refetch()

    } catch (err) {
      const message = getErrorMessage(err) || '送信に失敗しました'
      // 同じメールアドレスで参加済みのゲストは、二重に参加させず PIN の画面へ案内する（点検 53）
      if (!user && /既にグループに参加しています/.test(message)) {
        setJoinedAsNewMember(false)
        setPinEmail(guestEmail)
        setPinError('このメールアドレスはすでに参加しています。参加したときにメールで届いた PIN で入ってください。')
        openSheet('pin')
        return
      }
      setError(message)
    }
  }

  // 「操作」メニュー・申込内容の箱・メンバー管理・問い合わせ（マイページの貸切カードと共通の部品）
  const { bookingPhase, bookingActions } = useGroupBookingActions({
    group, user, existingMember, linkedReservation, linkedReservationStatus, handover,
    joinedCount: joinedMembers.length, candidateCount: activeCandidateDates.length,
    // 閉じる・取り下げ・キャンセル・抜けるのあとはグループ画面に居場所が無いのでマイページへ。
    // 申込だけ取り下げてグループを残したときは、この画面のまま読み直す（候補日を直して申し込み直す段階に戻る）
    onDone: ({ groupKept }) => (groupKept ? refetch() : navigate('/mypage?tab=reservations&sub=private')),
    onMembersChanged: () => refetch(),
  })

  // マイページの「操作」から ?open=dates / ?open=store-edit で来たら、そのシートを開く
  const openParam = searchParams.get('open')
  useEffect(() => {
    if (!openParam || !group?.id || !existingMemberId) return
    const sheet = openParam === 'dates' ? 'dates' : openParam === 'store-edit' && prepareStoreEdit() ? 'store-edit' : null
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      next.delete('open')
      if (sheet) next.set('sheet', sheet)
      return next
    }, { replace: true })
    // prepareStoreEdit は毎回作り直されるので依存に入れない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openParam, group?.id, existingMemberId])

  // 読み込み中の画面は、まだグループが無いときだけ。読み直し（送る直前の確認で候補日が変わった・保存の後など）で
  // 画面を作り直すと、開いているシートの入力（選んだ候補・店舗への連絡・電話番号・同意）が消える（2026-10-20 Codex staging 点検）
  const gate = inviteGateScreen({ loading: groupLoading, error: groupError, hasGroup: Boolean(group) })
  if (gate === 'loading') {
    return <InviteLoadingScreen />
  }

  if (gate === 'not-found' || !group) {
    return <InviteNotFoundScreen onBackToTop={() => navigate('/')} />
  }

  if (group.status === 'cancelled') {
    return <InviteCancelledScreen onBackToTop={() => navigate('/')} />
  }

  if (success) {
    return (
      <InviteJoinSuccessScreen
        generatedPin={generatedPin}
        isNewMember={joinedAsNewMember}
        guestEmail={guestEmail}
        pinMailStatus={pinMailStatus}
        progress={privateGroupProgress(group, linkedReservationStatus)}
        hasCandidates={activeCandidateDates.length > 0}
        isMember={Boolean(user)}
        onViewGroup={() => {
          // 次にやることのタブを開く（募集中は日程、確定は概要。点検 58）
          const progress = privateGroupProgress(group, linkedReservationStatus)
          setSuccess(false)
          setActiveTab(progress === 'confirmed' ? 'overview' : 'dates')
          refetch()
        }}
        onBackToTop={() => navigate('/')}
      />
    )
  }

  const scenario = group.scenario_masters as {
    id?: string
    slug?: string
    title?: string
    key_visual_url?: string
    player_count_min?: number
    player_count_max?: number
    effective_player_count_min?: number
    effective_player_count_max?: number
    characters?: unknown[]
  } | undefined
  const scenarioMin =
    scenario?.effective_player_count_min ?? scenario?.player_count_min ?? null
  const scenarioMax =
    scenario?.effective_player_count_max ?? scenario?.player_count_max ?? null
  const inviteBounds =
    scenarioMin != null &&
    scenarioMax != null &&
    scenarioMin > 0 &&
    scenarioMax >= scenarioMin
      ? { min: scenarioMin, max: scenarioMax }
      : null
  const inviteMemberCap = inviteBounds
    ? memberInvitationCap(inviteBounds)
    : null
  const organizerMember = group.members?.find(m => m.is_organizer)
  const organizerName = group.organizer_display_name || organizerMember?.guest_name || organizerMember?.users?.nickname || organizerMember?.users?.email?.split('@')[0] || 'メンバー'
  const memberCount = group?.joined_member_count ?? joinedMembers.length

  // 参加人数が上限に達しているか（シナリオ超過で締め切る）
  const isGroupFull =
    inviteMemberCap !== null && inviteMemberCap > 0 && memberCount >= inviteMemberCap

  // 主催者判定
  const isOrganizer = user && group?.organizer_id === user.id

  // 招待URL取得
  const getInviteUrl = () => `${window.location.origin}/group/invite/${group.invite_code}`

  // URLコピー
  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(getInviteUrl())
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      logger.error('Failed to copy URL')
    }
  }

  // LINEで共有
  const handleShareLine = () => {
    const scenarioTitle = group.scenario_masters?.title || 'シナリオ'
    const text = groupInviteShareText(scenarioTitle)
    const url = getInviteUrl()
    window.open(`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`, '_blank')
  }

  // 店舗への申込シート（?sheet=booking）を開く。入口は「いまの状態」の箱（チャットでは 1 行）・日程タブの表の下・
  // マイページのカードの「候補日を選んで店舗に申し込む」（2026-10-11 社長決定で行ごとの「この日で申し込む」はやめた）
  const handleOpenBookingDialog = () => {
    if (!isOrganizer || !group || !user) return
    if (!canMutateScheduleBeforeStoreReply) {
      toast.error('店舗の返答待ちのため、候補日の追加や予約リクエストの作成はできません')
      return
    }
    openSheet('booking')
  }

  const bookingSummary = (
    <BookingSummaryBox
      phase={bookingPhase}
      linkedReservation={linkedReservation}
      preferredStoreNames={preferredStoreNames.map(s => s.name)}
      memberCount={memberCount}
      confirmedPerformance={group.confirmed_performance}
      isOrganizer={Boolean(isOrganizer)}
      actions={bookingActions}
      embedded
    />
  )
  // 配役方法が未選択かつキャラクターが存在する場合
  // has_pre_reading=true のシナリオのみ配役フローを表示（表示目的のキャラクター登録では発火しない）
  const charAssignmentMethod = group.character_assignment_method as string | null
  const scenarioCharacters = ((group.scenario_masters as any)?.characters || []).filter((c: any) => !c.is_npc)
  const scenarioSurveyEnabled = effectiveSurvey?.survey_enabled === true && !effectiveSurvey.survey_url
  const needsCharAssignmentChoice = !!(isScheduleConfirmedUi && group.scenario_master_id && scenarioSurveyEnabled && scenarioCharacters.length > 0 && charAssignmentMethod == null)

  // 主催者の引き継ぎ確認画面（段階 3。?sheet=handover。チャットのお知らせからは &request=依頼 id つき）
  // 配役の全画面シート（決め方を選ぶ・やりたいキャラクターを選ぶ・配役を確定する）。日程確定後の参加者だけ
  if (isCastingSheet(activeSheet) && existingMemberId && group && isScheduleConfirmedUi) {
    return (
      <CastingSheetRoute
        sheet={activeSheet}
        group={group}
        memberId={existingMemberId}
        isOrganizer={Boolean(group.members?.find(m => m.id === existingMemberId)?.is_organizer)}
        scenarioTitle={scenario?.title}
        playerRange={{ min: scenarioMin, max: scenarioMax }}
        refetch={refetch}
        onBack={closeSheet}
      />
    )
  }

  // 店舗への申込シート（主催者・店舗への申込前。マイページのカードから ?sheet=booking で直接来ることもある）
  if (activeSheet === 'booking' && existingMemberId && group && user && isOrganizer) {
    return (
      <BookingRequestSheet
        group={group}
        myMemberId={existingMemberId}
        user={user}
        scenarioTitle={scenario?.title || ''}
        playerRange={{ min: scenarioMin, max: scenarioMax }}
        preferredStores={preferredStoreNames}
        organizerMember={organizerMember}
        canMutateSchedule={canMutateScheduleBeforeStoreReply}
        isCustomHoliday={isCustomHoliday}
        onClose={closeSheet}
        onSubmitted={() => { closeSheetReplace(); void refetch() }}
        onCandidatesChanged={() => { void refetch() }}
      />
    )
  }

  if (activeSheet === 'handover' && group && user) {
    return <HandoverScreen requestId={searchParams.get('request') ?? handover?.id ?? null} user={user} onBack={closeSheet} onFinished={async () => { closeSheetReplace(); await refetch() }} />
  }

  // 事前配役アンケートは、チャットの上の枠ではなく全画面のシートで開く（2026-10-05、ゲストが回答できない報告への対策）
  if (existingMemberId && (tabParam === 'survey' || activeSheet === 'survey') && group) {
    const surveyMemberId = existingMemberId
    return (
      <SurveyScreen
        groupId={group.id}
        memberId={surveyMemberId}
        scenarioTitle={scenario?.title}
        performance={group.confirmed_performance}
        charAssignmentMethod={charAssignmentMethod}
        characters={scenarioCharacters}
        onSubmitted={() => {
          // 状態の箱（未回答か）・概要の配役欄（回答済み N/M 名）・グループを読み直す
          void queryClient.invalidateQueries({ queryKey: ['group-survey-settings', group.id] })
          void queryClient.invalidateQueries({ queryKey: ['group-casting-status', group.id] })
          void refetch()
        }}
        onBack={() => (activeSheet === 'survey' ? closeSheet() : setActiveTab(isScheduleConfirmedUi ? 'overview' : 'dates'))}
      />
    )
  }

  // 参加中の人（会員・ゲスト）: グループページ刷新 段階 1（見出し・いまの状態・タブ・チャット）
  if (existingMemberId && group) {
    const chat = (
      <GroupChat
        groupId={group.id}
        currentMemberId={existingMemberId}
        members={group.members || []}
        fullHeight={true}
        messagesSource={chatMessages}
        chatStateSource={chatState}
        onOpenPins={() => setChatListSheet('pins')}
        channelKey={group.invite_code}
        onGoToSchedule={() => setActiveTab('dates')}
        onGoToOverview={() => setActiveTab('overview')}
        onGoToCasting={goToCasting}
        onOpenCastingSheet={sheet => openSheet(sheet)}
        onOpenSurvey={() => setActiveTab('survey')}
        onOpenHandover={requestId => openSheet('handover', { request: requestId })}
        scenarioId={group.scenario_master_id || undefined}
        organizationId={group.organization_id || undefined}
        performanceDate={group.confirmed_performance?.date}
        needsCharAssignmentChoice={needsCharAssignmentChoice}
        charAssignmentMethod={charAssignmentMethod}
        characters={scenarioCharacters}
        isOrganizer={group.members?.find(m => m.id === existingMemberId)?.is_organizer || false}
      />
    )
    return (
      <>
        <GroupMemberScreen
          group={group}
          scenario={scenario}
          playerRange={{ min: scenarioMin, max: scenarioMax }}
          isLoggedIn={Boolean(user)}
          userId={user?.id ?? null}
          reservationStatus={linkedReservationStatus ?? null}
          existingMemberId={existingMemberId}
          isOrganizer={Boolean(isOrganizer)}
          organizerName={organizerName}
          memberCount={memberCount}
          inviteMemberCap={inviteMemberCap}
          linkedReservation={linkedReservation}
          handover={handover}
          bookingPhase={bookingPhase}
          canMutateSchedule={canMutateScheduleBeforeStoreReply}
          survey={effectiveSurvey}
          preferredStores={preferredStoreNames}
          copied={copied}
          tabParam={tabParam === 'survey' ? null : tabParam}
          dateEditorOpen={activeSheet === 'dates' && Boolean(isOrganizer) && canMutateScheduleBeforeStoreReply}
          chatMessages={chatMessages}
          chatState={chatState}
          listSheet={chatListSheet}
          setListSheet={setChatListSheet}
          bookingActions={bookingActions}
          bookingSummary={bookingSummary}
          chat={chat}
          navigate={navigate}
          setTab={setActiveTab}
          openSheet={openSheet}
          closeSheet={closeSheet}
          openBooking={handleOpenBookingDialog}
          openStoreEdit={openStoreEditSheet}
          copyInvite={handleCopyUrl}
          shareLine={handleShareLine}
          getInviteUrl={getInviteUrl}
          refetch={refetch}
          submitDateResponses={submitDateResponses}
          formatDateJaMd={formatDateJaMd}
          isCustomHoliday={isCustomHoliday}
          onGuestSignOut={user ? null : () => {
            signOutGuestDevice()
            toast.success('この端末から退出しました。メールアドレスと PIN で、いつでも入り直せます')
          }}
        />

        {/* シート（グループ設定・希望店舗の編集） */}
        <GroupChatSheets
          showSettingsSheet={showSettingsSheet}
          showStoreEditSheet={showStoreEditSheet}
          group={group}
          scenario={scenario}
          joinedMembers={joinedMembers}
          memberCount={memberCount}
          inviteMemberCap={inviteMemberCap}
          user={user}
          existingMemberId={existingMemberId}
          isOrganizer={isOrganizer}
          isFilteredByScenario={isFilteredByScenario}
          isScheduleConfirmedUi={isScheduleConfirmedUi}
          canMutateScheduleBeforeStoreReply={canMutateScheduleBeforeStoreReply}
          actionLoading={actionLoading}
          loadingStoresForEdit={loadingStoresForEdit}
          savingStores={savingStores}
          selectedStoreIds={selectedStoreIds}
          preferredStoreNames={preferredStoreNames}
          allStores={allStores}
          setExistingMemberId={setExistingMemberId}
          setSelectedStoreIds={setSelectedStoreIds}
          navigate={navigate}
          refetch={refetch}
          leaveGroup={leaveGroup}
          formatDateJaMd={formatDateJaMd}
          closeSheet={closeSheet}
          closeSheetReplace={closeSheetReplace}
          openStoreEditSheet={openStoreEditSheet}
          clearGuestSession={clearGuestSession}
          handleSavePreferredStores={handleSavePreferredStores}
          onOpenInquiry={() => { closeSheetReplace(); bookingActions.openInquiry() }}
        />
        {bookingActions.dialogs}
      </>
    )
  }

  return (
    <>
    <GroupInviteView
      group={group}
      scenario={scenario}
      organizerName={organizerName}
      memberCount={memberCount}
      inviteMemberCap={inviteMemberCap}
      isGroupFull={isGroupFull}
      user={user}
      code={code}
      existingMemberId={existingMemberId}
      isScheduleConfirmedUi={isScheduleConfirmedUi}
      actionLoading={actionLoading}
      error={error}
      guestMode={showPinAuth ? 'pin' : code && hasGuestJoined(code) ? 'returning' : 'new'}
      isCustomHoliday={isCustomHoliday}
      guestName={guestName}
      guestEmail={guestEmail}
      pinEmail={pinEmail}
      pinCode={pinCode}
      pinError={pinError}
      couponLoading={couponLoading}
      coupons={coupons}
      selectedCoupon={selectedCoupon}
      selectedCouponId={selectedCouponId}
      perPersonPrice={perPersonPrice}
      discountAmount={discountAmount}
      finalAmount={finalAmount}
      setExistingMemberId={setExistingMemberId}
      setGuestName={setGuestName}
      setGuestEmail={setGuestEmail}
      setPinEmail={setPinEmail}
      setPinCode={setPinCode}
      setSelectedCouponId={setSelectedCouponId}
      navigate={navigate}
      refetch={refetch}
      leaveGroup={leaveGroup}
      openSheet={openSheet}
      closeSheet={closeSheet}
      clearGuestSession={clearGuestSession}
      handlePinAuth={handlePinAuth}
      handleSubmit={handleSubmit}
    />

    {bookingActions.dialogs}
    </>
  )
}
