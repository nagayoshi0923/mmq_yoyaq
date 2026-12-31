/**
 * スケジュール関連API
 *
 * 公演スケジュールの取得・作成・更新・削除を行う。
 * すべてバックエンド API (/api/schedule) 経由で、organization_id は
 * サーバ側で JWT から強制される。
 */
import type { StaffParticipationPlan } from '@/types/schedule'
import { apiClient } from '@/lib/apiClient'
import { supabase } from '@/lib/supabase'
import type { ScheduleEvent } from '@/types/schedule'

// API が返す schedule_events_staff_view 行（ScheduleEvent + DB のみの列）
type ScheduleEventRow = ScheduleEvent & {
  store_id: string
  capacity?: number
}

// 公演スケジュール関連のAPI
export const scheduleApi = {
  // 自分のスケジュールを取得（期間指定）
  // バックエンド API (/api/schedule?type=my-schedule) 経由で取得
  async getMySchedule(staffName: string, startDate: string, endDate: string) {
    const params = new URLSearchParams({
      type: 'my-schedule',
      staff_name: staffName,
      start: startDate,
      end: endDate,
    })
    return await apiClient.get<unknown[]>(`/api/schedule?${params.toString()}`)
  },

  // 指定月の公演を取得（通常公演 + 確定した貸切公演）
  // organizationId / skipOrgFilter: 互換のため残すがバックエンド側で JWT から取得する（無視される）
  // skipPrivateBookings: trueの場合、確定貸切予約のクエリをスキップ
  async getByMonth(year: number, month: number, _organizationId?: string, _skipOrgFilter?: boolean, skipPrivateBookings?: boolean) {
    const params = new URLSearchParams({
      type: 'by-month',
      year: String(year),
      month: String(month),
    })
    if (skipPrivateBookings) {
      params.set('skip_private_bookings', 'true')
    }
    return await apiClient.get<unknown[]>(`/api/schedule?${params.toString()}`)
  },

  // 日付範囲でスケジュールを取得（キット管理用）
  async getByDateRange(startDate: string, endDate: string, _organizationId?: string, includeCancelled = false) {
    const params = new URLSearchParams({
      type: 'by-date-range',
      start: startDate,
      end: endDate,
    })
    if (includeCancelled) {
      params.set('include_cancelled', 'true')
    }
    type ScheduleEventRow = {
      id: string
      date: string
      venue: string
      store_id: string
      scenario: string
      scenario_id?: string | null
      scenario_master_id?: string | null
      start_time: string
      end_time: string
      category: string
      is_cancelled: boolean
      is_private_request?: boolean
      is_private_booking?: boolean
      current_participants: number
      capacity: number
    }
    return await apiClient.get<ScheduleEventRow[]>(`/api/schedule?${params.toString()}`)
  },

  // シナリオIDで指定期間の公演を取得
  async getByScenarioId(scenarioId: string, startDate: string, endDate: string, _organizationId?: string) {
    const params = new URLSearchParams({
      type: 'by-scenario',
      scenario_id: scenarioId,
      start: startDate,
      end: endDate,
    })
    return await apiClient.get<unknown[]>(`/api/schedule?${params.toString()}`)
  },

  // 公演を作成
  // バックエンド API (POST /api/schedule) 経由。organization_id はサーバ側で JWT から強制。
  /**
   * 結果が分からなかった作成の要求 ID が、自分の作成として確定しているかを調べる（PR #1210）。
   * 確定していれば公演 ID、無ければ null（その要求では公演は作られていない）。処理中の同じ要求があれば終わるまで待つ。
   */
  async findCreatedByRequest(requestId: string): Promise<string | null> {
    const { data, error } = await supabase.rpc('find_schedule_event_create_request', { p_request_id: requestId })
    if (error) throw new Error(error.message)
    return typeof data === 'string' ? data : null
  },

  async create(eventData: {
    date: string
    store_id: string
    venue?: string
    scenario?: string
    scenario_master_id?: string | null
    organization_scenario_id?: string | null
    category: string
    start_time: string
    end_time: string
    capacity?: number
    gms?: string[]
    gm_roles?: Record<string, string>
    /** 作成と同じ取引で保存する担当（GM・スタッフ参加）。省略時は担当なしで作成 */
    staff_assignment?: { gms: string[]; gm_roles: Record<string, string>; entries: StaffParticipationPlan['entries'] }
    /** 作成の要求 ID（UUID）。同じ ID の作成はサーバーで 1 回だけ行う（staff_assignment と一緒に送る） */
    client_request_id?: string
    notes?: string
    time_slot?: string | null
    is_reservation_enabled?: boolean
    is_tentative?: boolean
    venue_rental_fee?: number
    organization_id?: string  // 互換のため受けるがサーバ側で無視される
    reservation_name?: string | null
    is_reservation_name_overwritten?: boolean
    is_private_request?: boolean
    reservation_id?: string | null
  }) {
    // organization_id はサーバ側で JWT から強制するので渡しても無視される
    return await apiClient.post<ScheduleEventRow>('/api/schedule', eventData)
  },

  // 公演を更新
  // バックエンド API (PATCH /api/schedule?id=...) 経由。organizationId は無視される。
  async update(
    id: string,
    updates: Partial<{
      date: string
      store_id: string
      venue: string
      scenario_master_id: string | null
      organization_scenario_id: string | null
      scenario: string
      category: string
      start_time: string
      end_time: string
      capacity: number
      gms: string[]
      gm_roles: Record<string, string>
      notes: string
      is_cancelled: boolean
      is_tentative: boolean
      is_reservation_enabled: boolean
      time_slot: string | null
      venue_rental_fee: number
      reservation_name: string | null
      is_reservation_name_overwritten: boolean
      is_private_request: boolean
      reservation_id: string | null
    }>,
    _organizationId?: string,
    expectedUpdatedAt?: string,
  ) {
    const params = new URLSearchParams({ id })
    if (expectedUpdatedAt) {
      params.set('expected_updated_at', expectedUpdatedAt)
    }
    return await apiClient.patch<ScheduleEventRow>(`/api/schedule?${params.toString()}`, updates)
  },

  // 表示人数を直接書く（「満席に設定」の互換用）。通常は予約の増減に合わせて DB トリガーが再計算するので使わない。
  // 整備 Phase 2: 画面からの直接 UPDATE をここに集約。
  async setCurrentParticipants(id: string, count: number) {
    return supabase.from('schedule_events').update({ current_participants: count }).eq('id', id)
  },

  // ─── 取り込み・一括処理用の直接書き込み（整備 Phase 2: 画面からの直接書き込みをここに集約） ───
  // 戻り値は supabase の { data, error } をそのまま返す（呼び出し側のエラー扱いを変えないため）。
  async insertMany(rows: Record<string, unknown>[]) {
    return supabase.from('schedule_events').insert(rows).select('id')
  },
  async updateFields(id: string, fields: Record<string, unknown>) {
    return supabase.from('schedule_events').update(fields).eq('id', id)
  },
  async deleteManyByIds(ids: string[]) {
    return supabase.from('schedule_events').delete().in('id', ids)
  },
  /** 公演を1件削除し、削除された行を返す（0 件のときは呼び出し側がエラーにする）。組織を渡したときは組織でも絞る */
  async deleteWithResult(id: string, organizationId?: string | null) {
    let q = supabase.from('schedule_events').delete().eq('id', id)
    if (organizationId) q = q.eq('organization_id', organizationId)
    return q.select('id')
  },
  /** 同じシナリオ名の公演を、マスタのシナリオに紐付け直す（ScenarioMatcher） */
  async relinkScenarioByTitle(oldTitle: string, scenario: { title: string; id: string }) {
    return supabase.from('schedule_events').update({ scenario: scenario.title, scenario_master_id: scenario.id }).eq('scenario', oldTitle)
  },

  // 公演を削除（関連する予約はDB側のFK設定に従って処理）
  async delete(id: string) {
    await apiClient.delete<void>(`/api/schedule?id=${encodeURIComponent(id)}`)
  },

  // 公演をキャンセル/復活
  async toggleCancel(id: string, isCancelled: boolean, cancellationReason?: string) {
    const params = new URLSearchParams({ id, action: 'toggle-cancel' })
    return await apiClient.patch<ScheduleEventRow>(`/api/schedule?${params.toString()}`, {
      is_cancelled: isCancelled,
      cancellation_reason: cancellationReason ?? null,
    })
  },

  // 中止でない全公演にデモ参加者を満席まで追加（既存データの修復も含む）
  async addDemoParticipantsToAllActiveEvents() {
    return await apiClient.post<{
      success: boolean
      message?: string
      successCount?: number
      errorCount?: number
    }>('/api/schedule?action=add-demo-participants', {})
  },

  // 誤って追加されたデモ予約を全削除
  async removeAllDemoReservations() {
    return await apiClient.post<{
      success: boolean
      deletedCount?: number
    }>('/api/schedule?action=remove-demo-reservations', {})
  },
}
