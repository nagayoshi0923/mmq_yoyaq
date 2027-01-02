/**
 * 事前描画（api/seo.ts）で使う、公開の店舗と直近の公開公演の読み取り（#1360・#1361・#1362）。
 *
 * - 公演は schedule_events_public（顧客情報・売上を含まない公開用ビュー）から、オープン・出張、
 *   公開中・予約受付中・貸切でない・取消でない回だけを、今日（JST）から 30 日以内で日付・開始の順に読む。
 * - 店舗は stores_public。店舗として数えるのは画面と同じ isPublicRegularStore（臨時・休止・事務所を除く）。
 * - 並び順は日付順だけ。どの団体も同じ扱い（優遇枠を作らない）。他団体の予約・売上は使わない。
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { isPublicRegularStore, storeDisplayName } from '../../src/lib/publicStoreName.js'
import { addDaysToDate, storeArea, todayJst, type StoreArea } from '../../src/lib/storeArea.js'

export const UPCOMING_DAYS = 30

export interface PublicStoreRow {
  id: string
  organization_id: string | null
  name: string | null
  short_name: string | null
  public_name: string | null
  address: string | null
  access_info: string | null
  region: string | null
  status: string | null
  ownership_type: string | null
  is_temporary: boolean | null
  temporary_venue_names: unknown
  display_order: number | null
}

export interface PublicOrgRow { id: string; slug: string; name: string }

export interface PublicStore {
  id: string
  name: string
  address: string | null
  accessInfo: string | null
  area: StoreArea | null
  organization: PublicOrgRow
}

export interface UpcomingEvent {
  id: string
  date: string
  startTime: string | null
  storeId: string | null
  storeName: string
  organization: PublicOrgRow | null
  organizationScenarioId: string | null
  scenarioTitle: string
  /** 空席あり / 満席（定員が分からなければ null） */
  hasSeats: boolean | null
}

const STORE_COLUMNS = 'id, organization_id, name, short_name, public_name, address, access_info, region, status, ownership_type, is_temporary, temporary_venue_names, display_order'

/** 公開中の団体（slug のあるもの）。MMQ 全体の案内に載せてよい承認済みの団体だけ（承認前の店は自分のページにだけ出る。2027-01-03） */
export async function listPublicOrganizations(db: SupabaseClient): Promise<PublicOrgRow[]> {
  const { data, error } = await db.from('organizations').select('id, slug, name').eq('is_active', true).eq('booking_site_status', 'approved').not('slug', 'is', null)
  if (error) throw error
  return (data ?? []) as PublicOrgRow[]
}

/** 公開中の店舗（団体を付けて。団体が公開中でない店舗は外す） */
export async function listPublicStores(db: SupabaseClient, orgs: PublicOrgRow[], organizationId?: string): Promise<PublicStore[]> {
  let query = db.from('stores_public').select(STORE_COLUMNS)
  if (organizationId) query = query.eq('organization_id', organizationId)
  const { data, error } = await query.order('display_order', { ascending: true, nullsFirst: false })
  if (error) throw error
  const orgById = new Map(orgs.map(o => [o.id, o]))
  const out: PublicStore[] = []
  for (const row of (data ?? []) as PublicStoreRow[]) {
    const organization = row.organization_id ? orgById.get(row.organization_id) : undefined
    if (!organization || !isPublicRegularStore(row) || row.status !== 'active') continue
    out.push({
      id: row.id,
      name: storeDisplayName(row, { organizationName: organization.name }),
      address: row.address?.trim() || null,
      accessInfo: row.access_info?.trim() || null,
      area: storeArea(row),
      organization,
    })
  }
  return out
}

interface EventRow {
  id: string
  date: string
  start_time: string | null
  store_id: string | null
  venue: string | null
  scenario: string | null
  organization_id: string | null
  organization_scenario_id: string | null
  max_participants: number | null
  capacity: number | null
  current_participants: number | null
}

/** 直近の公開公演。作品（organization_scenarios の id）・店舗・団体のどれかで絞る */
export async function listUpcomingEvents(db: SupabaseClient, filter: {
  organizationScenarioIds?: string[]
  storeIds?: string[]
  organizationId?: string
  limit?: number
}, ctx: { orgs: PublicOrgRow[]; stores: Array<{ id: string; name: string }> }, now: Date = new Date()): Promise<UpcomingEvent[]> {
  const from = todayJst(now)
  const to = addDaysToDate(from, UPCOMING_DAYS)
  let query = db.from('schedule_events_public')
    .select('id, date, start_time, store_id, venue, scenario, organization_id, organization_scenario_id, max_participants, capacity, current_participants')
    .gte('date', from).lte('date', to)
    .eq('is_cancelled', false)
    .in('category', ['open', 'offsite'])
    .not('published', 'is', false)
    .not('is_reservation_enabled', 'is', false)
    .not('is_private_booking', 'is', true)
  if (filter.organizationScenarioIds) {
    if (filter.organizationScenarioIds.length === 0) return []
    query = query.in('organization_scenario_id', filter.organizationScenarioIds)
  }
  if (filter.storeIds) {
    if (filter.storeIds.length === 0) return []
    query = query.in('store_id', filter.storeIds)
  }
  if (filter.organizationId) query = query.eq('organization_id', filter.organizationId)
  const { data, error } = await query
    .order('date', { ascending: true }).order('start_time', { ascending: true }).order('id', { ascending: true })
    .limit(filter.limit ?? 10)
  if (error) throw error
  const orgById = new Map(ctx.orgs.map(o => [o.id, o]))
  const storeById = new Map(ctx.stores.map(s => [s.id, s]))
  return ((data ?? []) as EventRow[]).map(row => {
    const capacity = row.max_participants ?? row.capacity
    return {
      id: row.id,
      date: row.date,
      startTime: row.start_time,
      storeId: row.store_id,
      storeName: (row.store_id && storeById.get(row.store_id)?.name) || row.venue?.trim() || '店舗未定',
      organization: row.organization_id ? orgById.get(row.organization_id) ?? null : null,
      organizationScenarioId: row.organization_scenario_id,
      scenarioTitle: row.scenario?.trim() || '',
      hasSeats: capacity == null ? null : capacity - (row.current_participants ?? 0) > 0,
    }
  })
}
