import '../_shared/outbound-guard.ts'
import { gmCandidateVersion } from '../_shared/gmCandidateVersion.ts'
// @ts-nocheck
// Discord Bot経由で通知を送信（ボタン付き）
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getDiscordSettings, getNotificationSettings } from '../_shared/organization-settings.ts'
import { errorResponse, getCorsHeaders, sanitizeErrorMessage, timingSafeEqualString, verifyAuth, getServiceRoleKey, isCronOrServiceRoleCall } from '../_shared/security.ts'
import { loadPrivateBookingNotificationContext, loadPrivateBookingAssignedStaff } from '../_shared/private-booking-notification-context.ts'
import { buildDiscordUserMentions } from '../_shared/discord-mentions.ts'
import { deleteRequestMessages } from '../_shared/gm-request-notices.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = getServiceRoleKey()
// フォールバック用（組織設定がない場合）
const FALLBACK_DISCORD_BOT_TOKEN = Deno.env.get('DISCORD_BOT_TOKEN')

// Supabaseクライアントを初期化
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

function isSystemCall(req: Request): boolean {
  return isCronOrServiceRoleCall(req)
}

function timeToMinutes(time: string): number {
  const [h, m] = (time || '').split(':')
  return (parseInt(h || '0', 10) * 60) + parseInt(m || '0', 10)
}

function overlaps(startA: string, endA: string, startB: string, endB: string): boolean {
  const aS = timeToMinutes(startA)
  const aE = timeToMinutes(endA)
  const bS = timeToMinutes(startB)
  const bE = timeToMinutes(endB)
  return aS < bE && aE > bS
}

async function getOrgIdForBooking(booking: any): Promise<string | null> {
  if (booking?.organization_id) return booking.organization_id
  if (booking?.id) {
    const { data } = await supabase
      .from('reservations')
      .select('organization_id')
      .eq('id', booking.id)
      .maybeSingle()
    if (data?.organization_id) return data.organization_id
  }
  // scenario_master_id 単独での組織推定は禁止。
  // 同一マスタが複数組織に登録されると maybeSingle が不定な組織を返すため。
  return null
}

async function resolveScenarioMasterId(booking: any): Promise<string | null> {
  if (booking?.scenario_master_id) return booking.scenario_master_id

  if (booking?.id) {
    const { data } = await supabase
      .from('reservations')
      .select('scenario_master_id, scenario_id')
      .eq('id', booking.id)
      .maybeSingle()
    if (data?.scenario_master_id) return data.scenario_master_id
    if (data?.scenario_id) {
      const { data: master } = await supabase
        .from('scenario_masters')
        .select('id')
        .eq('id', data.scenario_id)
        .maybeSingle()
      if (master?.id) return master.id
    }
  }

  if (booking?.scenario_id) {
    const { data: master } = await supabase
      .from('scenario_masters')
      .select('id')
      .eq('id', booking.scenario_id)
      .maybeSingle()
    if (master?.id) return master.id
  }

  return null
}

async function computeConflictCandidateOrders(
  booking: any,
  gmNames: string[]
): Promise<Set<number>> {
  const candidates = booking?.candidate_datetimes?.candidates || []
  if (!candidates.length || !gmNames.length) return new Set()

  const orgId = await getOrgIdForBooking(booking)
  if (!orgId) return new Set()

  const dates = Array.from(new Set(candidates.map((c: any) => c.date).filter(Boolean)))
  if (!dates.length) return new Set()

  // 同チャンネルに複数GMがいる場合は union で⚠️を付ける
  const { data: events } = await supabase
    .from('schedule_events')
    .select('date, start_time, end_time, gms, scenario')
    .eq('organization_id', orgId)
    .eq('is_cancelled', false)
    .in('date', dates)
    .overlaps('gms', gmNames)

  const conflictOrders = new Set<number>()
  for (const candidate of candidates) {
    const cStart = (candidate.startTime || '').substring(0, 5)
    const cEnd = (candidate.endTime || '').substring(0, 5)
    if (!candidate.date || !cStart || !cEnd) continue

    const dateEvents = (events || []).filter((e: any) => e.date === candidate.date)
    const hasConflict = dateEvents.some((e: any) => {
      const eStart = (e.start_time || '').substring(0, 5)
      const eEnd = (e.end_time || '').substring(0, 5)
      if (!eStart || !eEnd) return false
      return overlaps(cStart, cEnd, eStart, eEnd)
    })
    if (hasConflict) conflictOrders.add(candidate.order)
  }
  return conflictOrders
}

interface PrivateBookingNotification {
  type: 'insert' | 'resend'
  table: string
  // 個別再通知: 指定した場合、この staff_id の GM 1人だけに送る（一括ではなく個別ボタン用）
  target_staff_id?: string
  record: {
    id: string
    organization_id?: string  // マルチテナント対応
    customer_name: string
    customer_email: string
    customer_phone: string
    scenario_id: string
    scenario_title: string
    participant_count: number
    candidate_datetimes: {
      candidates: Array<{
        order: number
        date: string
        timeSlot: string
        startTime: string
        endTime: string
      }>
      requestedStores?: Array<{
        storeId: string
        storeName: string
      }>
    }
    notes?: string
    created_at: string
  }
}

async function fetchScenarioTitle(scenarioMasterId: string, organizationId?: string | null): Promise<string | null> {
  try {
    if (organizationId) {
      const { data, error } = await supabase
        .from('organization_scenarios_with_master')
        .select('title')
        .eq('id', scenarioMasterId)
        .eq('organization_id', organizationId)
        .maybeSingle()
      if (error) {
        console.error('❌ Error fetching scenario title:', error)
        return null
      }
      if (data?.title) return data.title
    }

    const { data, error } = await supabase
      .from('scenario_masters')
      .select('title')
      .eq('id', scenarioMasterId)
      .maybeSingle()
    if (error) {
      console.error('❌ Error fetching scenario title from masters:', error)
      return null
    }
    return data?.title || null
  } catch (e) {
    console.error('❌ Exception fetching scenario title:', e)
    return null
  }
}

// 個別チャンネルに通知をキューへ積む
async function sendNotificationToGMChannels(booking: any, targetStaffId?: string, isResend = false) {
  console.log('📤 Sending notifications to individual GM channels...' + (targetStaffId ? ` (single GM: ${targetStaffId})` : ''))
  console.log(`📋 Scenario ID (raw): ${booking.scenario_id}, scenario_master_id: ${booking.scenario_master_id}`)

  const orgIdForBooking = await getOrgIdForBooking(booking)
  if (!orgIdForBooking) {
    console.error('❌ organization_id を特定できないため通知を中止します（他組織への誤通知防止）')
    return
  }

  const {data: currentBooking,error: bookingError} = await supabase.from('reservations')
    .select('candidate_datetimes').eq('id',booking.id).eq('organization_id',orgIdForBooking).single()
  if(bookingError || !currentBooking) throw new Error('予約の候補日時を確認できません')
  booking = {...booking,candidate_datetimes:currentBooking.candidate_datetimes}

  const scenarioMasterId = await resolveScenarioMasterId(booking)
  if (!scenarioMasterId) {
    console.log('⚠️ scenario_master_id を解決できないため通知を中止します')
    return
  }

  console.log(`📋 Scenario Master ID: ${scenarioMasterId} / org: ${orgIdForBooking}`)

  const eligibleStaff = await loadPrivateBookingAssignedStaff(supabase, orgIdForBooking, scenarioMasterId)
  const assignedStaffIds = eligibleStaff.map((staff: any) => staff.id)

  // 「未回答(pending)」行を担当GM全員に確保する。
  // pending 行は通常 create_private_booking_request RPC が予約作成時の担当GMに対して作るが、
  // 予約後に担当になったGM（例: 担当データ復旧後の松井）には行が無く、Discordは届いても
  // 貸切管理ページの GM回答状況に「未回答」として出てこない。再通知のたびに現在の担当GMへ
  // pending 行を upsert（既存は触らない）することで、後から担当になったGMも一覧に表示される。
  if (booking.id && assignedStaffIds.length > 0) {
    const pendingRows = assignedStaffIds.map((sid: string) => ({
      organization_id: orgIdForBooking,
      reservation_id: booking.id,
      staff_id: sid,
      response_status: 'pending',
      available_candidates: null,
    }))
    const { error: pendingErr } = await supabase
      .from('gm_availability_responses')
      .upsert(pendingRows, { onConflict: 'reservation_id,staff_id', ignoreDuplicates: true })
    if (pendingErr) {
      console.error('⚠️ GM未回答行の確保に失敗:', pendingErr)
    } else {
      console.log(`📝 未回答行を確保: ${pendingRows.length} 件（既存は維持）`)
    }
  }

  // 個別再通知の場合は対象の1人だけに絞る（担当に含まれない場合は何もしない）
  let sendStaffIds = targetStaffId
    ? assignedStaffIds.filter((id: string) => id === targetStaffId)
    : assignedStaffIds
  // 全員への再通知は、まだ回答していない人にだけ送る（回答済みの人に同じ打診を重ねない）
  if (isResend && !targetStaffId && booking.id && sendStaffIds.length > 0) {
    const { data: answered, error: answeredErr } = await supabase
      .from('gm_availability_responses')
      .select('staff_id')
      .eq('reservation_id', booking.id)
      .eq('organization_id', orgIdForBooking)
      .not('responded_at', 'is', null)
    if (answeredErr) throw answeredErr
    const answeredIds = new Set((answered || []).map((r: any) => r.staff_id))
    sendStaffIds = sendStaffIds.filter((id: string) => !answeredIds.has(id))
    console.log(`📋 再通知: 回答済み ${answeredIds.size} 人を除き ${sendStaffIds.length} 人へ`)
  }
  if (sendStaffIds.length === 0) {
    console.log('⚠️ 送信対象GMなし（個別指定が担当外、または担当0）')
    return
  }

  const gmStaff = eligibleStaff.filter((staff: any) => sendStaffIds.includes(staff.id) && staff.discord_channel_id)

  if (!gmStaff || gmStaff.length === 0) {
    console.log('⚠️ No assigned GMs with Discord channels found')
    return
  }
  
  console.log(`📋 Found ${gmStaff.length} GM(s) with Discord channels:`, gmStaff.map((g: any) => g.name).join(', '))
  
  // チャンネルIDの重複を除外（同じチャンネルに複数回送信しないため）
  const uniqueChannels = new Map<string, { channelId: string, gmNames: string[], userIds: string[], staffIds: string[] }>()
  gmStaff.forEach((gm: any) => {
    const channelId = gm.discord_channel_id?.trim()
    if (channelId) {
      if (uniqueChannels.has(channelId)) {
        const channel = uniqueChannels.get(channelId)!
        channel.gmNames.push(gm.name)
        channel.staffIds.push(gm.id)
        if (gm.discord_user_id) {
          channel.userIds.push(gm.discord_user_id)
        }
      } else {
        uniqueChannels.set(channelId, {
          channelId,
          gmNames: [gm.name],
          userIds: gm.discord_user_id ? [gm.discord_user_id] : [],
          staffIds: [gm.id]
        })
      }
    }
  })
  
  console.log(`📋 Unique channels to notify: ${uniqueChannels.size} (from ${gmStaff.length} GMs)`)
  
  if (isResend && uniqueChannels.size > 0) {
    const { error } = await supabase.from('discord_notification_queue').delete()
      .eq('organization_id', orgIdForBooking)
      .eq('reference_id', booking.id)
      .eq('notification_type', 'private_booking_request')
      .in('webhook_url', [...uniqueChannels.keys()].map(id => `https://discord.com/api/v10/channels/${id}/messages`))
    if (error) throw error

    // 同じ申込の古い打診を消してから送り直す（同じ申込の打診が2つ並ばないように）
    const discordForCleanup = await getDiscordSettings(supabase, orgIdForBooking)
    if (discordForCleanup.botToken) {
      for (const channelId of uniqueChannels.keys()) {
        try {
          const removed = await deleteRequestMessages(fetch, discordForCleanup.botToken, channelId, booking.id)
          if (removed > 0) console.log(`🧹 古い打診を ${removed} 件削除 (channel=${channelId})`)
        } catch (cleanupErr) {
          console.warn('⚠️ 古い打診の削除に失敗（送信は続ける）:', channelId, cleanupErr instanceof Error ? cleanupErr.message : cleanupErr)
        }
      }
    }
  }

  // 各ユニークなチャンネルに通知をキューへ積む（送信は retry-discord-notifications が担当）
  const notificationPromises = Array.from(uniqueChannels.values()).map(async ({ channelId, gmNames, userIds }) => {
    console.log(`📥 Queuing notification to channel ${channelId} (GMs: ${gmNames.join(', ')}, UserIDs: ${userIds.join(', ')})`)
    return enqueueDiscordNotification(channelId, booking, gmNames, userIds)
  })
  
  // 全ての通知を並行送信
  const results = await Promise.allSettled(notificationPromises)
  
  // 結果をログ出力 + 送信成功したGMの notified_at をセット（未送信→未回答へ）
  const channelEntries = Array.from(uniqueChannels.values())
  const sentStaffIds: string[] = []
  results.forEach((result, index) => {
    const { channelId, gmNames, staffIds } = channelEntries[index]
    if (result.status === 'fulfilled') {
      console.log(`✅ Notification queued to channel ${channelId} (GMs: ${gmNames.join(', ')})`)
      sentStaffIds.push(...staffIds)
    } else {
      console.error(`❌ Failed to queue notification to channel ${channelId}:`, result.reason)
    }
  })

  // 送信できたGMは「送信済み(notified_at)」にする → 貸切管理で「未送信」から「未回答」に変わる
  if (booking.id && sentStaffIds.length > 0) {
    const { error: notifiedErr } = await supabase
      .from('gm_availability_responses')
      .update({ notified_at: new Date().toISOString() })
      .eq('reservation_id', booking.id)
      .eq('organization_id', orgIdForBooking)
      .in('staff_id', sentStaffIds)
    if (notifiedErr) {
      console.error('⚠️ notified_at の更新に失敗:', notifiedErr)
    } else {
      console.log(`🕓 notified_at をセット: ${sentStaffIds.length} GM`)
    }
  }
}

// 曜日を取得するヘルパー関数（JST固定）
function getDayOfWeek(dateString: string): string {
  const d = new Date(`${dateString}T12:00:00+09:00`)
  const parts = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', weekday: 'narrow' }).formatToParts(d)
  return parts.find(p => p.type === 'weekday')?.value ?? ''
}

// Discord通知をキューに積む（送信はリトライ関数が担当）
async function enqueueDiscordNotification(channelId: string, booking: any, gmNames: string[], userIds: string[] = []) {
  // チャンネルIDが空の場合はエラー
  if (!channelId || channelId.trim() === '') {
    throw new Error('Discord channel ID is not set. Please configure discord_channel_id in staff table.')
  }
  
  const timeSlotMap: Record<string,string> = {
    'morning': '朝',
    'afternoon': '昼', 
    'evening': '夜',
    '朝': '朝',
    '昼': '昼',
    '夜': '夜'
  }

  const candidates = booking.candidate_datetimes?.candidates || []
  const candidateVersion = await gmCandidateVersion(candidates)
  const conflictOrders = await computeConflictCandidateOrders(booking, gmNames)
  
  // メッセージ本文を作成
  const scenarioTitle = booking.scenario_title || booking.title || 'シナリオ名不明'
  const candidateCount = candidates.length
  const createdDate = new Date(booking.created_at).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })
  
  let messageContent = `**【貸切希望】${scenarioTitle}（候補${candidateCount}件）を受け付けました。**\n`
  messageContent += `出勤可能な日程を選択してください。\n\n`
  if (conflictOrders.size > 0) {
    const list = Array.from(conflictOrders).sort((a, b) => a - b).map(n => `候補${n}`).join(', ')
    messageContent += `⚠️ **既存予定と重複の可能性あり**: ${list}\n`
    messageContent += `（自分の予定を確認してから選択してください）\n\n`
  }
  messageContent += `**予約受付日：** ${createdDate}\n`
  messageContent += `**シナリオ：** ${scenarioTitle}\n`
  messageContent += `**参加人数：** ${booking.participant_count}名\n`
  messageContent += `**予約者：** ${booking.customer_name || '名前不明'}\n`

  // 候補日程をボタンとして表示（日時詳細付き）
  const components: Array<{type:number;components:Array<{type:number;style:number;label:string;custom_id:string}>}> = []
  const maxButtons = Math.min(candidates.length, 6) // 最大6個まで（Discord ActionRow 5個 × ボタン5個 = 25個が上限だが、UIの都合で6個に制限）
  
  for (let i = 0; i < maxButtons; i++) {
    const candidate = candidates[i]
    const timeSlot = timeSlotMap[candidate.timeSlot] || candidate.timeSlot
    
    // 月/日形式に変換（例: 2025-11-25 → 11/25）
    const dateMatch = candidate.date.match(/\d{4}-(\d{2})-(\d{2})/)
    const shortDate = dateMatch ? `${parseInt(dateMatch[1])}/${parseInt(dateMatch[2])}` : candidate.date
    
    if (i % 5 === 0) {
      components.push({
        type: 1,
        components: []
      })
    }
    
    // ボタンラベル: "候補1: 11/25 夜 18:00-21:00"
    const order = candidate.order ?? (i + 1)
    const warn = conflictOrders.has(order) ? '⚠️ ' : ''
    const buttonLabel = `${warn}候補${i + 1}: ${shortDate} ${timeSlot} ${candidate.startTime}-${candidate.endTime}`
    
    components[components.length - 1].components.push({
      type: 2,
      style: 3, // 緑色
      label: buttonLabel.substring(0, 80), // Discord制限：80文字まで
      custom_id: `date_${i + 1}_${booking.id}_${candidateVersion}`
    })
  }
  
  // 「全て不可」ボタンを別の行に追加
  components.push({
    type: 1,
    components: [
      {
        type: 2,
        style: 4, // 赤色
        label: "全て不可",
        custom_id: `gm_unavailable_${booking.id}_${candidateVersion}`
      }
    ]
  })

  // discord_user_id がある担当GMのみ個別メンションする。
  // @here は共有チャンネルで担当外多数に届くため使わない。
  const { mentionPrefix, allowedMentions } = buildDiscordUserMentions(userIds)
  const discordPayload = {
    content: mentionPrefix ? `${mentionPrefix}\n\n${messageContent}` : messageContent,
    components: components,
    allowed_mentions: allowedMentions,
  }

  const orgId = await getOrgIdForBooking(booking)
  if (!orgId) {
    throw new Error('organization_id is not available for booking')
  }

  const notificationType = 'private_booking_request'
  const referenceId = booking?.id || null
  const webhookUrl = `https://discord.com/api/v10/channels/${channelId}/messages`

  // 直接送信を試みる（即時配信）
  const discord = await getDiscordSettings(supabase, orgId)
  if (discord.botToken) {
    try {
      const directResponse = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bot ${discord.botToken}`
        },
        body: JSON.stringify(discordPayload)
      })

      if (directResponse.ok) {
        console.log(`✅ Discord通知を即時送信 (channel=${channelId})`)
        // 成功記録をキューに保存（重複防止・履歴用）
        await supabase
          .from('discord_notification_queue')
          .upsert({
            organization_id: orgId,
            webhook_url: webhookUrl,
            message_payload: discordPayload,
            notification_type: notificationType,
            reference_id: referenceId,
            status: 'completed',
            retry_count: 0,
            max_retries: 3,
            next_retry_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          }, {
            onConflict: 'organization_id,notification_type,reference_id,webhook_url',
            ignoreDuplicates: true
          })
        return { sent: true }
      }

      const errorText = await directResponse.text()
      console.warn(`⚠️ 即時送信失敗 (HTTP ${directResponse.status})、キューにフォールバック:`, errorText.slice(0, 200))
    } catch (sendErr) {
      console.warn('⚠️ 即時送信エラー、キューにフォールバック:', sendErr)
    }
  }

  // 直接送信に失敗した場合、キューに入れてリトライ関数に委任
  const { data: queued, error: queueError } = await supabase
    .from('discord_notification_queue')
    .upsert({
      organization_id: orgId,
      webhook_url: webhookUrl,
      message_payload: discordPayload,
      notification_type: notificationType,
      reference_id: referenceId,
      status: 'pending',
      retry_count: 0,
      max_retries: 3,
      next_retry_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }, {
      onConflict: 'organization_id,notification_type,reference_id,webhook_url',
      ignoreDuplicates: true
    })
    .select('id')
    .maybeSingle()

  if (queueError) throw queueError

  if (!queued?.id) {
    console.log(`⏭️ Duplicate notification skipped (reservation=${referenceId}, channel=${channelId})`)
    return { skipped: true }
  }

  console.log(`📥 Queued Discord notification: ${queued.id} (reservation=${referenceId}, channel=${channelId})`)
  return { queued_id: queued.id }
}

serve(async (req) => {
  const origin = req.headers.get('origin')
  const corsHeaders = getCorsHeaders(origin)

  // CORSプリフライトリクエストの処理
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // 🔒 認可:
    // - DB Webhook / cron（service role）からの呼び出しを許可
    // - それ以外は admin / license_admin / owner のみ許可（誤爆防止）
    let callerUserId: string | null = null
    if (!isSystemCall(req)) {
      const auth = await verifyAuth(req, ['admin', 'license_admin', 'owner'])
      if (!auth.success) {
        return errorResponse(auth.error || 'forbidden', auth.statusCode || 403, corsHeaders)
      }
      callerUserId = auth.user!.id
    }

    const body = await req.text()
    const payload: PrivateBookingNotification = JSON.parse(body)
    
    const payloadType = (payload.type || '').toLowerCase()
    if (payloadType !== 'insert' && payloadType !== 'resend') {
      return new Response(
        JSON.stringify({ message: 'Not a new booking' }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      )
    }

    const isResend = payloadType === 'resend'
    console.log(`✅ Processing ${isResend ? 'resend' : 'insert'} operation`)
    let booking
    try {
      booking = await loadPrivateBookingNotificationContext(supabase, payload.record?.id, callerUserId)
    } catch (error) {
      console.error('Notification context rejected:', error)
      return errorResponse('Notification request is not permitted', 403, corsHeaders)
    }

    // デモ予約の場合は通知をスキップ
    if (booking.reservation_source === 'demo' || booking.reservation_source === 'demo_auto') {
      return new Response(
        JSON.stringify({ message: 'Demo reservation - notification skipped' }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      )
    }

    const organizationId = await getOrgIdForBooking(booking)
    const scenarioMasterId = await resolveScenarioMasterId(booking)

    // 予約データにscenario_titleがない場合（reservationsテーブルなど）、DBから取得を試みる
    if (!booking.scenario_title && !booking.title && scenarioMasterId) {
      console.log('ℹ️ Scenario title missing in payload, fetching from DB...')
      const title = await fetchScenarioTitle(scenarioMasterId, organizationId)
      if (title) {
        booking.scenario_title = title
        console.log(`✅ Fetched scenario title: ${title}`)
      }
    }

    if (scenarioMasterId) {
      booking.scenario_master_id = scenarioMasterId
      booking.scenario_id = scenarioMasterId
    }
    if (organizationId) {
      booking.organization_id = organizationId
    }
    
    // 組織設定を取得
    if (organizationId) {
      const discordSettings = await getDiscordSettings(supabase, organizationId)
      if (discordSettings.botToken) console.log('✅ Using organization-specific Discord settings')
      
      // 通知設定をチェック
      const notificationSettings = await getNotificationSettings(supabase, organizationId)
      if (!notificationSettings.privateBookingDiscord) {
        console.log('⚠️ Discord notifications are disabled for this organization')
        return new Response(
          JSON.stringify({ message: 'Discord notifications are disabled' }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
        )
      }
    }
    
    // Bot Tokenが無い場合はキューにも積まない（リトライ側が送れないため）
    const discordSettingsForSend = organizationId ? await getDiscordSettings(supabase, organizationId) : { botToken: FALLBACK_DISCORD_BOT_TOKEN }
    if (!discordSettingsForSend?.botToken) {
      console.error('❌ Discord Bot Token not configured')
      return new Response(
        JSON.stringify({ error: 'Discord Bot Token not configured' }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
      )
    }
    
    // 各GMの個別チャンネルに通知をキューへ積む（送信は retry-discord-notifications が担当）
    await sendNotificationToGMChannels(booking, payload.target_staff_id, isResend)

    return new Response(
      JSON.stringify({ 
        message: 'Individual notifications queued successfully',
        booking_id: booking.id
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    )

  } catch (error) {
    console.error('Error:', error)
    return new Response(
      JSON.stringify({ error: sanitizeErrorMessage(error) }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
    )
  }
})

