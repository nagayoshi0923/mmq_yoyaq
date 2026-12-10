/**
 * クーポン関連のAPI
 *
 * read / write はすべて バックエンド API (/api/coupons) 経由。
 * organization_id はサーバー側で JWT から取得するため、クライアントからは渡さない。
 * 顧客向け / 管理者向けの両方を含む。
 */
import { apiClient, ApiClientError } from '../apiClient'
import { logger } from '@/utils/logger'
import type {
  CustomerCoupon,
  CouponUsage,
  CouponCampaign
} from '@/types'

// キャンペーン統計
export interface CampaignStats {
  totalGranted: number
  totalUsed: number
  totalRemaining: number
  totalDiscountAmount: number
}

// キャンペーン作成・更新用データ
export interface CampaignFormData {
  name: string
  description?: string | null
  discount_type: 'fixed' | 'percentage'
  discount_amount: number
  max_uses_per_customer: number
  target_type: 'all' | 'specific_scenarios' | 'specific_organization'
  target_ids?: string[] | null
  target_store_ids?: string[] | null
  same_scenario_once?: boolean
  trigger_type: 'registration' | 'manual'
  valid_from?: string | null
  valid_until?: string | null
  coupon_expiry_days?: number | null
  coupon_expiry_months?: number | null
  murder_mystery_only?: boolean
  usage_valid_from?: string | null
  usage_valid_until?: string | null
  // 配布拡張
  max_total_grants?: number | null
  max_grants_per_customer?: number | null
  coupon_code?: string | null
  notify_on_grant?: boolean
  // 使用拡張
  min_order_amount?: number | null
  combinable?: boolean
  allowed_weekdays?: number[] | null
  allowed_time_slots?: string[] | null
  // 顧客向け表示
  display_name?: string | null
  display_image_url?: string | null
  customer_terms?: string | null
  internal_memo?: string | null
  is_active: boolean
}

/**
 * ログインユーザーの利用可能クーポン一覧を取得
 *
 * @param organizationId 対象組織ID（予約先の組織でフィルタ。省略時はサーバ側で JWT の orgId を使う）
 */
export async function getAvailableCoupons(
  organizationId?: string
): Promise<CustomerCoupon[]> {
  try {
    const params = new URLSearchParams({ type: 'available' })
    if (organizationId) params.set('organization_id', organizationId)
    return await apiClient.get<CustomerCoupon[]>(`/api/coupons?${params}`)
  } catch (err) {
    logger.error('利用可能クーポン取得エラー:', err)
    return []
  }
}

/**
 * ログインユーザーのクーポン一覧を取得（全ステータス）
 * マイページ表示用
 */
export async function getAllCoupons(): Promise<CustomerCoupon[]> {
  try {
    return await apiClient.get<CustomerCoupon[]>('/api/coupons?type=all')
  } catch (err) {
    logger.error('クーポン一覧取得エラー:', err)
    return []
  }
}

/**
 * 新規登録クーポンを付与
 * NOTE: 電話番号での重複チェックは廃止（真正性を確認できないため）
 * 重複防止は customer_coupons の UNIQUE 制約 (campaign_id, customer_id) で担保
 * @param customerId 顧客ID（サーバ側で JWT の user_id と一致するか検証）
 * @param _organizationId 互換性のため受け取るが、サーバ側で JWT から決定する
 * @returns 付与されたクーポン数
 */
export async function grantRegistrationCoupon(
  customerId: string,
  organizationId?: string
): Promise<{ granted: number; skipped: boolean; reason?: string }> {
  try {
    return await apiClient.post<{ granted: number; skipped: boolean; reason?: string }>(
      '/api/coupons?action=grant-registration',
      { customer_id: customerId, organization_id: organizationId ?? undefined }
    )
  } catch (err) {
    logger.error('クーポン付与エラー:', err)
    return { granted: 0, skipped: true, reason: '付与に失敗しました' }
  }
}

/**
 * 予約したあとで既存の予約にクーポンを使う（マイページの「この予約に使う」）。
 * 公演当日（日本時間）だけ使える。当日でなければサーバーが断り、code='not_performance_day' を返す（20261020190000）。
 * @param customerCouponId 顧客クーポンID
 * @param reservationId 紐づける予約ID（任意）
 * @returns 使用結果
 */
export async function useCoupon(
  customerCouponId: string,
  reservationId?: string
): Promise<UseCouponResult> {
  try {
    return await apiClient.post<UseCouponResult>(
      '/api/coupons?action=use',
      {
        customer_coupon_id: customerCouponId,
        reservation_id: reservationId ?? null,
      }
    )
  } catch (err) {
    logger.error('クーポン使用エラー:', err)
    const message = err instanceof Error ? err.message : 'クーポン使用に失敗しました'
    const code = err instanceof ApiClientError && typeof err.body?.code === 'string' ? err.body.code : undefined
    return { success: false, error: message, code }
  }
}

/** 予約後のクーポン使用の結果。code はサーバーが断った理由（'not_performance_day' = 公演当日ではない） */
export interface UseCouponResult {
  success: boolean
  error?: string
  code?: string
}

/**
 * 予約に適用済みのクーポンを来店時に「もぎる」（来店確認の印を付ける。消費は予約時のまま）。
 * 既に確認済みなら成功で何もしない。
 */
export async function redeemCouponUsage(
  usageId: string
): Promise<RedeemCouponUsageResult> {
  try {
    return await apiClient.post<RedeemCouponUsageResult>(
      '/api/coupons?action=redeem-usage',
      { usage_id: usageId }
    )
  } catch (err) {
    logger.error('来店確認エラー:', err)
    const message = err instanceof Error ? err.message : '来店確認を記録できませんでした'
    const code = err instanceof ApiClientError && typeof err.body?.code === 'string' ? err.body.code : undefined
    return { success: false, error: message, code }
  }
}

/** 来店確認（もぎる）の結果。code はサーバーが断った理由（'not_performance_day' = 公演当日ではない） */
export interface RedeemCouponUsageResult {
  success: boolean
  redeemed_at?: string
  already_redeemed?: boolean
  error?: string
  code?: string
}

/** スタッフ向け: 予約に付いたクーポンと来店確認の状態 */
export interface ReservationCouponStatus {
  usage_id: string
  reservation_id: string
  discount_amount: number
  campaign_name: string | null
  used_at: string | null
  redeemed_at: string | null
  redeemed_source: string | null
}

export async function getReservationCouponStatuses(reservationIds: string[]): Promise<ReservationCouponStatus[]> {
  if (reservationIds.length === 0) return []
  try {
    const params = new URLSearchParams({ type: 'reservation-coupons', reservation_ids: reservationIds.join(',') })
    return await apiClient.get<ReservationCouponStatus[]>(`/api/coupons?${params}`)
  } catch (err) {
    // 取得失敗を「クーポンなし」にしない（来店確認・割引の見落としを防ぐ。呼び出し側の React Query で再試行し、前の結果を残す。#1148）
    logger.error('予約のクーポン取得エラー:', err)
    throw err
  }
}

/**
 * 現在進行中の予約を取得（クーポン使用時の紐付け用）
 * 本日以降の対象の確定予約を返す。利用条件は使用前にサーバーで確認する。
 * 通常予約、貸切公演（参加メンバー含む）、スタッフ予約の全てに対応
 */
export async function getCurrentReservations(): Promise<Array<{
  id: string
  scenario_title: string
  store_name: string
  date: string
  time: string
}>> {
  try {
    return await apiClient.get<Array<{
      id: string
      scenario_title: string
      store_name: string
      date: string
      time: string
    }>>('/api/coupons?type=current-reservations')
  } catch (err) {
    logger.error('予約取得エラー:', err)
    throw err
  }
}

/**
 * クーポン使用履歴を取得
 */
export async function getCouponUsageHistory(): Promise<CouponUsage[]> {
  try {
    return await apiClient.get<CouponUsage[]>('/api/coupons?type=usages')
  } catch (err) {
    logger.error('クーポン使用履歴取得エラー:', err)
    return []
  }
}

// =========================================
// 管理者向けAPI
// =========================================

/**
 * キャンペーン一覧を取得（組織単位）
 */
export async function getCampaigns(): Promise<CouponCampaign[]> {
  try {
    return await apiClient.get<CouponCampaign[]>('/api/coupons?type=campaigns')
  } catch (err) {
    logger.error('キャンペーン一覧取得エラー:', err)
    return []
  }
}

/**
 * キャンペーンを作成
 */
export async function createCampaign(
  formData: CampaignFormData
): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    return await apiClient.post<{ success: boolean; id?: string; error?: string }>(
      '/api/coupons?action=create-campaign',
      formData
    )
  } catch (err) {
    logger.error('キャンペーン作成エラー:', err)
    const message = err instanceof Error ? err.message : '作成に失敗しました'
    return { success: false, error: message }
  }
}

/**
 * キャンペーンを更新
 */
export async function updateCampaign(
  id: string,
  formData: Partial<CampaignFormData>
): Promise<{ success: boolean; error?: string }> {
  try {
    const params = new URLSearchParams({ action: 'update-campaign', id })
    return await apiClient.patch<{ success: boolean; error?: string }>(
      `/api/coupons?${params}`,
      formData
    )
  } catch (err) {
    logger.error('キャンペーン更新エラー:', err)
    const message = err instanceof Error ? err.message : '更新に失敗しました'
    return { success: false, error: message }
  }
}

/**
 * キャンペーンの有効/無効を切り替え
 */
export async function toggleCampaignActive(
  id: string
): Promise<{ success: boolean; isActive?: boolean; error?: string }> {
  try {
    const params = new URLSearchParams({ action: 'toggle-campaign-active', id })
    return await apiClient.patch<{ success: boolean; isActive?: boolean; error?: string }>(
      `/api/coupons?${params}`,
      {}
    )
  } catch (err) {
    logger.error('キャンペーン状態更新エラー:', err)
    const message = err instanceof Error ? err.message : '状態の変更に失敗しました'
    return { success: false, error: message }
  }
}

/**
 * 顧客にクーポンを手動付与
 */
export async function grantCouponToCustomer(
  campaignId: string,
  customerId: string,
  uses?: number
): Promise<{ success: boolean; couponId?: string; error?: string }> {
  try {
    return await apiClient.post<{ success: boolean; couponId?: string; error?: string }>(
      '/api/coupons?action=grant-to-customer',
      { campaign_id: campaignId, customer_id: customerId, ...(uses != null ? { uses } : {}) }
    )
  } catch (err) {
    logger.error('クーポン付与エラー:', err)
    const message = err instanceof Error ? err.message : '付与に失敗しました'
    return { success: false, error: message }
  }
}

/**
 * キャンペーンの統計を取得
 */
export async function getCampaignStats(
  campaignId: string
): Promise<CampaignStats | null> {
  try {
    const params = new URLSearchParams({ type: 'campaign-stats', campaign_id: campaignId })
    return await apiClient.get<CampaignStats>(`/api/coupons?${params}`)
  } catch (err) {
    logger.error('キャンペーン統計取得エラー:', err)
    return null
  }
}

/**
 * 顧客がコード入力でクーポンを取得
 */
export async function redeemCouponByCode(
  code: string
): Promise<{ success: boolean; couponId?: string; campaignName?: string; error?: string }> {
  try {
    return await apiClient.post<{ success: boolean; couponId?: string; campaignName?: string; error?: string }>(
      '/api/coupons?action=redeem-code',
      { code }
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'コードの引き換えに失敗しました'
    return { success: false, error: message }
  }
}

/**
 * 顧客一覧を検索（クーポン付与用）
 */
export async function searchCustomers(
  query: string
): Promise<Array<{ id: string; name: string; email: string; phone: string | null }>> {
  try {
    const params = new URLSearchParams({ type: 'search-customers', q: query })
    return await apiClient.get<Array<{ id: string; name: string; email: string; phone: string | null }>>(
      `/api/coupons?${params}`
    )
  } catch (err) {
    logger.error('顧客検索エラー:', err)
    return []
  }
}

/**
 * クーポン使用を取り消して残数を復元する（管理者向け）
 * coupon_usages を削除し、customer_coupons.uses_remaining を +1 する
 */
export async function restoreCouponUsage(
  couponUsageId: string,
  customerCouponId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const params = new URLSearchParams({
      action: 'restore-usage',
      usage_id: couponUsageId,
      customer_coupon_id: customerCouponId,
    })
    return await apiClient.delete<{ success: boolean; error?: string }>(`/api/coupons?${params}`)
  } catch (err) {
    logger.error('クーポン使用取り消しエラー:', err)
    const message = err instanceof Error ? err.message : '復元に失敗しました'
    return { success: false, error: message }
  }
}

/**
 * 顧客クーポンの使用履歴を取得（管理者向け）
 */
export async function getCouponUsagesForAdmin(
  customerCouponId: string
): Promise<Array<{
  id: string
  reservation_id: string | null
  discount_amount: number
  used_at: string
  reservation_title: string | null
}>> {
  try {
    const params = new URLSearchParams({ type: 'admin-usages', customer_coupon_id: customerCouponId })
    return await apiClient.get<Array<{
      id: string
      reservation_id: string | null
      discount_amount: number
      used_at: string
      reservation_title: string | null
    }>>(`/api/coupons?${params}`)
  } catch (err) {
    logger.error('クーポン使用履歴取得エラー:', err)
    return []
  }
}

/**
 * 指定顧客の保有クーポン一覧を取得（管理者向け・自組織が配布した分）
 */
export async function getCustomerCoupons(
  customerId: string
): Promise<CustomerCoupon[]> {
  try {
    const params = new URLSearchParams({ type: 'customer-coupons', customer_id: customerId })
    return await apiClient.get<CustomerCoupon[]>(`/api/coupons?${params}`)
  } catch (err) {
    logger.error('顧客クーポン一覧取得エラー:', err)
    return []
  }
}

/**
 * 保有クーポンの残使用回数を調整（管理者向け）
 * 店舗で利用失敗した等で残回数がズレた場合にスタッフが直す。
 */
export async function adjustCouponUses(
  customerCouponId: string,
  usesRemaining: number
): Promise<{ success: boolean; error?: string }> {
  try {
    const params = new URLSearchParams({ action: 'adjust-coupon-uses' })
    return await apiClient.patch<{ success: boolean; error?: string }>(
      `/api/coupons?${params}`,
      { customer_coupon_id: customerCouponId, uses_remaining: usesRemaining }
    )
  } catch (err) {
    logger.error('クーポン残回数調整エラー:', err)
    const message = err instanceof Error ? err.message : '調整に失敗しました'
    return { success: false, error: message }
  }
}

/**
 * 未使用クーポンを取消（管理者向け・誤付与の取り消し）
 * 使用履歴があるクーポンは取消不可（その場合は restoreCouponUsage）
 */
export async function revokeCoupon(
  customerCouponId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const params = new URLSearchParams({ action: 'revoke-coupon', customer_coupon_id: customerCouponId })
    return await apiClient.delete<{ success: boolean; error?: string }>(`/api/coupons?${params}`)
  } catch (err) {
    logger.error('クーポン取消エラー:', err)
    const message = err instanceof Error ? err.message : '取消に失敗しました'
    return { success: false, error: message }
  }
}

/**
 * キャンペーンに紐づくクーポン一覧を取得（顧客情報付き）
 */
export async function getCampaignCoupons(
  campaignId: string
): Promise<Array<CustomerCoupon & { customers?: { name: string; email: string } }>> {
  try {
    const params = new URLSearchParams({ type: 'campaign-coupons', campaign_id: campaignId })
    return await apiClient.get<Array<CustomerCoupon & { customers?: { name: string; email: string } }>>(
      `/api/coupons?${params}`
    )
  } catch (err) {
    logger.error('キャンペーンクーポン取得エラー:', err)
    return []
  }
}

export interface CouponTargetOptions {
  organization_id: string
  stores: Array<{ id: string; name: string }>
  scenarios: Array<{ id: string; scenario_master_id: string; scenario_masters: { title: string } | null }>
}
export function getCouponTargetOptions(): Promise<CouponTargetOptions> {
  return apiClient.get<CouponTargetOptions>('/api/coupons?type=target-options')
}

export function previewCouponUse(customerCouponId: string, reservationId: string): Promise<{ success: boolean; discount_amount: number }> {
  return apiClient.post('/api/coupons?action=preview-use', { customer_coupon_id: customerCouponId, reservation_id: reservationId })
}

export interface CustomerCouponUsageHistory {
  id: string
  discount_amount: number
  used_at: string | null
  reservation: { id: string; title: string; requested_datetime: string | null }
}

/** 自組織で発行・使用された履歴。取得失敗を「履歴なし」に変換しない。 */
export async function getCustomerCouponUsages(customerId: string): Promise<CustomerCouponUsageHistory[]> {
  const params = new URLSearchParams({ type: 'customer-usages', customer_id: customerId })
  return apiClient.get<CustomerCouponUsageHistory[]>(`/api/coupons?${params}`)
}
