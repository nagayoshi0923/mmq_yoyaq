import '../_shared/outbound-guard.ts'
/**
 * Square の売上（店ごと）・カード手数料・資金調達の返済額を、月ごとの「実際の入出金」へ取り込む。
 * pg_cron から1時間ごとに呼ばれる（20261230090000）。Square は読み取りだけ。
 * 鍵 SQUARE_ACCESS_TOKEN（Edge Function の秘密の設定）が無いあいだは何もしない。
 */

// @ts-nocheck
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  getCorsHeaders,
  getServiceRoleKey,
  isCronOrServiceRoleCall,
  errorResponse,
  sanitizeErrorMessage,
} from '../_shared/security.ts'
import { ITEM_STORE_OVERRIDES, buildDiscountItems, buildSquareItems, type AppliedDiscount, monthRange, monthUtcBounds, monthsToSync, type CapitalEntry } from './logic.ts'

const SQUARE_BASE = 'https://connect.squareup.com'
// クインズワルツ（Square の持ち主）。別の組織で使うときは SQUARE_SYNC_ORGANIZATION_ID で変える。
const DEFAULT_ORGANIZATION_ID = 'a0000000-0000-0000-0000-000000000001'

async function squareFetch(token: string, path: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${SQUARE_BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Square ${path} ${res.status}: ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : {}
}

/** Reporting API。長い集計は {"error":"Continue wait"} が返るので待って同じものを送り直す。 */
async function reportingLoad(token: string, query: Record<string, unknown>): Promise<any[]> {
  for (let i = 0; i < 15; i++) {
    const body = await squareFetch(token, '/reporting/v1/load', { method: 'POST', body: JSON.stringify({ query }) })
    if (body?.error === 'Continue wait') {
      await new Promise((r) => setTimeout(r, 2000))
      continue
    }
    if (body?.error) throw new Error(`Square reporting: ${String(body.error).slice(0, 300)}`)
    return Array.isArray(body?.data) ? body.data : []
  }
  throw new Error('Square reporting: 集計が終わりませんでした')
}

async function listAll(token: string, path: string, key: string): Promise<any[]> {
  const out: any[] = []
  let cursor: string | undefined
  for (let page = 0; page < 50; page++) {
    const sep = path.includes('?') ? '&' : '?'
    const body = await squareFetch(token, `${path}${cursor ? `${sep}cursor=${encodeURIComponent(cursor)}` : ''}`)
    out.push(...(body?.[key] ?? []))
    cursor = body?.cursor
    if (!cursor) break
  }
  return out
}

async function loadMonth(token: string, ym: string, locations: Array<{ id: string; name: string }>) {
  const { first, last } = monthRange(ym)
  const sales = await reportingLoad(token, {
    measures: ['Sales.total_collected_amount'],
    dimensions: ['Sales.location_name'],
    timeDimensions: [{ dimension: 'Sales.local_reporting_timestamp', dateRange: [first, last] }],
  })
  const overrideSales: Array<{ locationName: string; storeName: string; amount: number }> = []
  for (const override of ITEM_STORE_OVERRIDES) {
    const rows = await reportingLoad(token, {
      measures: ['ItemTransactions.item_net_sales_with_tax'],
      dimensions: ['ItemTransactions.location_name'],
      timeDimensions: [{ dimension: 'ItemTransactions.local_reporting_timestamp', dateRange: [first, last] }],
      filters: [{ member: 'ItemTransactions.item_name', operator: 'contains', values: [override.itemKeyword] }],
    })
    for (const row of rows) {
      overrideSales.push({
        locationName: String(row['ItemTransactions.location_name'] ?? ''),
        storeName: override.storeName,
        amount: Number(row['ItemTransactions.item_net_sales_with_tax'] ?? 0),
      })
    }
  }
  const fees = await reportingLoad(token, {
    measures: ['Fees.amount_money'],
    timeDimensions: [{ dimension: 'Fees.local_reporting_timestamp', dateRange: [first, last] }],
  })

  // 返済額は入金（payout）の明細のうち SQUARE_CAPITAL_PAYMENT。月末の分は翌月の入金に入るので10日先まで見る。
  const { start, end } = monthUtcBounds(ym)
  const searchEnd = new Date(new Date(end).getTime() + 10 * 86400 * 1000).toISOString()
  const capitalEntries: CapitalEntry[] = []
  for (const location of locations) {
    const payouts = await listAll(
      token,
      `/v2/payouts?location_id=${location.id}&begin_time=${encodeURIComponent(start)}&end_time=${encodeURIComponent(searchEnd)}&limit=100`,
      'payouts',
    )
    for (const payout of payouts) {
      const entries = await listAll(token, `/v2/payouts/${payout.id}/payout-entries?limit=100`, 'payout_entries')
      for (const entry of entries) {
        if (entry?.type !== 'SQUARE_CAPITAL_PAYMENT') continue
        capitalEntries.push({
          locationName: location.name,
          effectiveAt: new Date(entry.effective_at).toISOString(),
          amount: Number(entry?.gross_amount_money?.amount ?? 0),
        })
      }
    }
  }

  // 割引: 割引のある注文を集計から拾い、注文の中身から割引の名前ごとに足す
  const discountedOrders = await reportingLoad(token, {
    measures: ['Sales.discounts_amount'],
    dimensions: ['Sales.order_id'],
    timeDimensions: [{ dimension: 'Sales.local_reporting_timestamp', dateRange: [first, last] }],
    filters: [{ member: 'Sales.discounts_amount', operator: 'lt', values: [0] }],
    limit: 5000,
  })
  const orderIds = discountedOrders.map((row) => String(row['Sales.order_id'] ?? '')).filter(Boolean)
  const appliedDiscounts: AppliedDiscount[] = []
  for (let i = 0; i < orderIds.length; i += 100) {
    const body = await squareFetch(token, '/v2/orders/batch-retrieve', {
      method: 'POST',
      body: JSON.stringify({ order_ids: orderIds.slice(i, i + 100) }),
    })
    for (const order of body?.orders ?? []) {
      for (const d of order?.discounts ?? []) {
        appliedDiscounts.push({
          name: String(d?.name ?? ''),
          faceAmount: d?.amount_money?.amount != null ? Number(d.amount_money.amount) : null,
          applied: Number(d?.applied_money?.amount ?? 0),
        })
      }
    }
  }

  return [...buildSquareItems({
    ym,
    salesByLocation: sales.map((row) => ({
      locationName: String(row['Sales.location_name'] ?? ''),
      amount: Number(row['Sales.total_collected_amount'] ?? 0),
    })),
    overrideSales,
    feeAmount: fees.reduce((sum, row) => sum + Number(row['Fees.amount_money'] ?? 0), 0),
    capitalEntries,
  }), ...buildDiscountItems(appliedDiscounts)]
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req.headers.get('origin'))
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return errorResponse('Method Not Allowed', 405, corsHeaders)
  if (!isCronOrServiceRoleCall(req)) return errorResponse('Unauthorized', 401, corsHeaders)

  const token = (Deno.env.get('SQUARE_ACCESS_TOKEN') ?? '').trim()
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  if (!token) return json({ success: true, skipped: 'SQUARE_ACCESS_TOKEN が未設定' })

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', getServiceRoleKey())
    const organizationId = (Deno.env.get('SQUARE_SYNC_ORGANIZATION_ID') ?? DEFAULT_ORGANIZATION_ID).trim()
    const locationsBody = await squareFetch(token, '/v2/locations')
    const locations = (locationsBody?.locations ?? [])
      .filter((l: any) => l?.id && l?.name)
      .map((l: any) => ({ id: l.id, name: l.name }))

    const syncedAt = new Date().toISOString()
    const results = []
    for (const ym of monthsToSync(new Date())) {
      const items = await loadMonth(token, ym, locations)
      const { data, error } = await supabase.rpc('upsert_square_monthly_actuals', {
        p_org: organizationId,
        p_month: `${ym}-01`,
        p_items: items,
        p_synced_at: syncedAt,
      })
      if (error) throw error
      results.push({ month: ym, items: items.length, result: data })
    }
    return json({ success: true, syncedAt, results })
  } catch (error) {
    console.error('[sync-square-actuals]', error)
    return json({ success: false, error: sanitizeErrorMessage(error) }, 500)
  }
})
