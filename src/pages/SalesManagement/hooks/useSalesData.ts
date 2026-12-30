import { calculateEventGmCost, resolveGmCostIdentity, type EventStaffAssignmentLike } from '@/lib/compensation'
import { useState, useEffect, useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { invalidateEverywhere } from '@/lib/queryInvalidation'
import { useSalaryOrganization } from '@/hooks/useSalaryOrganization'
import { getCurrentOrganizationId } from '@/lib/organization'
import { salesApi } from '@/lib/api'
import { salaryReportApi } from '@/lib/api/salaryReportApi'
import { SalesData } from '@/types'
import { logger } from '@/utils/logger'
import { fetchSalarySettingsForPeriod, type SalarySettingsResolver } from '@/hooks/useSalarySettings'
import { getLicenseAmountForStore, type ScenarioPricing, type StoreOwnershipType } from '@/lib/pricing'
import {
  getThisMonthRangeJST,
  getLastMonthRangeJST,
  getThisWeekRangeJST,
  getLastWeekRangeJST,
  getPastDaysRangeJST,
  getThisYearRangeJST,
  getLastYearRangeJST,
  getDaysDiff,
  formatDateJST
} from '@/utils/dateUtils'

interface Store {
  id: string
  name: string
  short_name: string
  ownership_type?: 'corporate' | 'franchise' | 'office'
  franchise_fee?: number
  franchise_fee_type?: 'fixed' | 'percent'  // FC料金の方式（fixed=定額 / percent=売上の％）
  franchise_fee_percent?: number  // percent 方式のときの割合（%）
  transport_allowance?: number  // 交通費（担当店舗以外のスタッフが出勤した場合に加算）
  fixed_costs?: Array<{
    item: string
    amount: number
    frequency?: 'monthly' | 'yearly' | 'one-time'
    startDate?: string
    endDate?: string
  }>
}

// 売上計算用のイベント型（schedule_eventsから取得したデータ）
interface SalesEvent {
  id: string
  date: string
  store_id: string
  scenario_master_id?: string
  scenario?: string
  category: string
  start_time?: string
  end_time?: string
  current_participants?: number
  max_participants?: number
  capacity?: number
  is_cancelled: boolean
  gms?: string[]
  gm_roles?: Record<string, string> // GM役割 { "GM名": "main" | "sub" | "reception" | "staff" | "observer" }
  staff_assignments?: EventStaffAssignmentLike[] | null // 担当表（ID 照合）
  venue_rental_fee?: number // 場所貸し公演料金
  actual_participants?: number
  has_demo_participant?: boolean
}

/** 固定給の社員（固定費の社員1〜4で数える）。公演ごとのGM報酬からは外す（えいきち 12/30「1はい」でえなみ・さくも、12/31「社員は4人で30万円ずつ」「わたし」でえいきちも） */
export const FIXED_SALARY_GM_NAMES = new Set(['えなみ', 'さく', 'ソラ', 'えいきち'])

type UpcomingSummary = { count: number; revenue: number; licenseCost: number; gmCost: number }

/** 満席か（貸切は満席と同じ扱い）。人数は実参加→予約人数、定員は max_participants→capacity→8 */
export function isEventFull(event: Pick<SalesEvent, 'category' | 'current_participants' | 'actual_participants' | 'max_participants' | 'capacity'>): boolean {
  if (event.category === 'private') return true
  const participants = event.actual_participants || event.current_participants || 0
  const capacity = event.max_participants || event.capacity || 8
  return participants >= capacity
}

// F-4: FC料金（フランチャイズ手数料）の算出。
// franchise_fee_type='fixed'（既定・未設定含む）は従来どおり定額（円）、
// 'percent' は公演売上に対する割合（%）で算出する。
// eventRevenue は「対象範囲の売上」（公演ごとなら当該公演売上、店舗合計なら店舗の合計売上）。
function calcFranchiseFee(store: Store | undefined, eventRevenue: number): number {
  if (!store || store.ownership_type !== 'franchise') return 0
  if (store.franchise_fee_type === 'percent') {
    return Math.round(eventRevenue * (store.franchise_fee_percent ?? 0) / 100)
  }
  // fixed（または type 未設定）: 従来どおり定額
  return store.franchise_fee ?? 0
}

// localStorage キー
const STORAGE_KEY_START_DATE = 'sales-custom-start-date'
const STORAGE_KEY_END_DATE = 'sales-custom-end-date'
const STORAGE_KEY_PERIOD = 'sales-selected-period'

export const salesDataKeys = {
  stores: ['sales-stores'] as const,
  data: (startDate: string, endDate: string, storeIds: string, ownershipFilter: string) =>
    ['sales-data', startDate, endDate, storeIds, ownershipFilter] as const,
}

/** 純粋なデータ取得関数（React Query の queryFn） */
export async function fetchSalesDataForPeriod(
  startDateStr: string,
  endDateStr: string,
  storeIds: string[],
  ownershipFilter: 'corporate' | 'franchise' | undefined,
  allStores: Store[],
  expectedOrgId: string
): Promise<SalesData> {
  const organizationId = await getCurrentOrganizationId()
  if (!organizationId || organizationId !== expectedOrgId) throw new Error('組織を確認できないため売上を計算できません。再読み込みしてください。')

  const startDate = new Date(startDateStr + 'T00:00:00+09:00')
  const endDate = new Date(endDateStr + 'T23:59:59+09:00')
  const daysDiff = getDaysDiff(startDate, endDate)

  let chartStartDate: Date
  let chartEndDate: Date

  if (daysDiff <= 31) {
    chartStartDate = new Date(startDate)
    chartEndDate = new Date(endDate)
  } else {
    chartStartDate = new Date(startDate.getFullYear(), startDate.getMonth(), 1)
    chartEndDate = new Date(startDate.getFullYear() + 1, startDate.getMonth(), 0)
  }

  const [eventsData, costInputs, settingsForDate] = await Promise.all([
    salesApi.getSalesByPeriod(formatDateJST(chartStartDate), formatDateJST(chartEndDate)),
    salaryReportApi.salesCosts(formatDateJST(chartStartDate), formatDateJST(chartEndDate), organizationId),
    fetchSalarySettingsForPeriod(formatDateJST(chartStartDate), formatDateJST(chartEndDate), organizationId),
  ])

  let events = eventsData
  const miscTransactions = costInputs.transactions
  const staffList = costInputs.staff
  const staffByName = new Map<string, string[]>()
  staffList.forEach(s => staffByName.set(s.name, s.stores || []))
  const staffById = new Map<string, { stores: string[] | null }>(staffList.map(s => [s.id, { stores: s.stores ?? null }]))

  // 店舗フィルタリング
  let filteredStores = allStores
  if (ownershipFilter) {
    filteredStores = ownershipFilter === 'corporate'
      ? filteredStores.filter(s => s.ownership_type === 'corporate' || s.ownership_type === 'office')
      : filteredStores.filter(s => s.ownership_type === ownershipFilter)
  }
  const filteredStoreIds = ownershipFilter ? filteredStores.map(s => s.id) : []

  if (ownershipFilter && filteredStoreIds.length > 0) {
    if (storeIds.length > 0) {
      const validStoreIds = storeIds.filter(id => filteredStoreIds.includes(id))
      events = events.filter(e => (validStoreIds.length > 0 ? validStoreIds : filteredStoreIds).includes(e.store_id))
    } else {
      events = events.filter(e => filteredStoreIds.includes(e.store_id))
    }
  } else if (storeIds.length > 0) {
    events = events.filter(e => storeIds.includes(e.store_id))
  }

  if (ownershipFilter && filteredStoreIds.length > 0 && storeIds.length > 0) {
    const validStoreIds = storeIds.filter(id => filteredStoreIds.includes(id))
    if (validStoreIds.length > 0) filteredStores = filteredStores.filter(s => validStoreIds.includes(s.id))
  } else if (storeIds.length > 0) {
    filteredStores = filteredStores.filter(s => storeIds.includes(s.id))
  }

  return calculateSalesData(events, filteredStores, startDate, endDate, miscTransactions, settingsForDate, staffByName, staffById)
}

interface ActiveSalesParams {
  startDate: string
  endDate: string
  storeIds: string[]
  ownershipFilter?: 'corporate' | 'franchise'
}

function periodToDateRange(period: string, customStart: string, customEnd: string): { startDate: string; endDate: string } | null {
  if (period === 'custom') {
    if (!customStart || !customEnd) return null
    return { startDate: customStart, endDate: customEnd }
  }
  let result
  switch (period) {
    case 'thisMonth': result = getThisMonthRangeJST(); break
    case 'lastMonth': result = getLastMonthRangeJST(); break
    case 'thisWeek': result = getThisWeekRangeJST(); break
    case 'lastWeek': result = getLastWeekRangeJST(); break
    case 'last7days': result = getPastDaysRangeJST(7); break
    case 'last30days': result = getPastDaysRangeJST(30); break
    case 'thisYear': result = getThisYearRangeJST(); break
    case 'lastYear': result = getLastYearRangeJST(); break
    default: result = getThisMonthRangeJST()
  }
  return { startDate: result.startDateStr, endDate: result.endDateStr }
}

export function useSalesData() {
  const { organizationId, isLoading: organizationLoading, error: organizationError } = useSalaryOrganization()
  // localStorage から初期値を復元
  const [selectedPeriod, setSelectedPeriod] = useState(() =>
    typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_PERIOD) || 'thisMonth' : 'thisMonth'
  )
  const [customStartDate, setCustomStartDate] = useState(() =>
    typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_START_DATE) || '' : ''
  )
  const [customEndDate, setCustomEndDate] = useState(() =>
    typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_END_DATE) || '' : ''
  )
  const [dateRange, setDateRange] = useState({ startDate: '', endDate: '' })

  // アクティブなクエリパラメータ（これが変わると React Query が再フェッチ）
  const [activeParams, setActiveParams] = useState<ActiveSalesParams | null>(null)

  const queryClient = useQueryClient()

  // localStorage 同期
  useEffect(() => {
    if (typeof window !== 'undefined' && selectedPeriod) localStorage.setItem(STORAGE_KEY_PERIOD, selectedPeriod)
  }, [selectedPeriod])
  useEffect(() => {
    if (typeof window !== 'undefined' && customStartDate) localStorage.setItem(STORAGE_KEY_START_DATE, customStartDate)
  }, [customStartDate])
  useEffect(() => {
    if (typeof window !== 'undefined' && customEndDate) localStorage.setItem(STORAGE_KEY_END_DATE, customEndDate)
  }, [customEndDate])

  // 店舗一覧（React Query）
  const { data: stores = [], error: storesError } = useQuery<Store[]>({
    queryKey: [...salesDataKeys.stores, organizationId],
    enabled: !!organizationId,
    queryFn: () => salesApi.getStores(),
    staleTime: 30 * 60 * 1000,
  })

  // 売上データ（React Query）
  const queryKey = activeParams
    ? salesDataKeys.data(
        activeParams.startDate,
        activeParams.endDate,
        activeParams.storeIds.slice().sort().join(','),
        activeParams.ownershipFilter ?? 'all'
      )
    : null

  const { data: salesData = null, isLoading: loading, error: salesError } = useQuery<SalesData | null>({
    queryKey: [...(queryKey ?? ['sales-data-disabled']), organizationId],
    queryFn: () => fetchSalesDataForPeriod(
      activeParams!.startDate,
      activeParams!.endDate,
      activeParams!.storeIds,
      activeParams!.ownershipFilter,
      stores,
      organizationId!
    ),
    enabled: !!organizationId && queryKey !== null && stores.length > 0,
    retry: false,
    staleTime: 5 * 60 * 1000,
  })

  // 直営店の画面（店舗の絞り込み無し）では、収支の比較用にフランチャイズ店の分も読む。
  // 実際の入金（Square）には大宮などのフランチャイズ店の売上も入っているため（えいきち 12/30「入れる」）
  const wantFranchise = !!activeParams && activeParams.ownershipFilter === 'corporate' && activeParams.storeIds.length === 0
    && stores.some(store => store.ownership_type === 'franchise')
  const { data: franchiseSalesData = null } = useQuery<SalesData | null>({
    queryKey: [...salesDataKeys.data(activeParams?.startDate ?? '', activeParams?.endDate ?? '', '', 'franchise'), organizationId],
    queryFn: () => fetchSalesDataForPeriod(activeParams!.startDate, activeParams!.endDate, [], 'franchise', stores, organizationId!),
    enabled: !!organizationId && wantFranchise,
    retry: false,
    staleTime: 5 * 60 * 1000,
  })
  // ライセンス料の「実際と計算上のずれ」の内訳用: 1か月だけを見ているとき、前の月の公演から計算したライセンス料も読む。
  // 実際は公演の翌月に払うため（えいきち 12/30「なんでMMQ計算とずれるのか」「それを書かないとだめ」）
  const prevMonthRange = (() => {
    if (!activeParams) return null
    const [sy, sm, sd] = activeParams.startDate.split('-').map(Number)
    const [ey, em, ed] = activeParams.endDate.split('-').map(Number)
    const lastDay = new Date(Date.UTC(ey, em, 0)).getUTCDate()
    if (sd !== 1 || sy !== ey || sm !== em || ed !== lastDay) return null
    const py = sm === 1 ? sy - 1 : sy
    const pm = sm === 1 ? 12 : sm - 1
    const pad = (n: number) => String(n).padStart(2, '0')
    return { startDate: `${py}-${pad(pm)}-01`, endDate: `${py}-${pad(pm)}-${pad(new Date(Date.UTC(py, pm, 0)).getUTCDate())}` }
  })()
  const { data: prevMonthLicenseCost = null } = useQuery<number | null>({
    queryKey: ['sales-data', 'prev-month-license', prevMonthRange?.startDate ?? '', activeParams?.storeIds.slice().sort().join(',') ?? '', activeParams?.ownershipFilter ?? 'all', wantFranchise, organizationId],
    queryFn: async () => {
      const license = (data: SalesData) => data.heldLicenseCost ?? data.totalLicenseCost
      const main = await fetchSalesDataForPeriod(prevMonthRange!.startDate, prevMonthRange!.endDate, activeParams!.storeIds, activeParams!.ownershipFilter, stores, organizationId!)
      const fc = wantFranchise ? await fetchSalesDataForPeriod(prevMonthRange!.startDate, prevMonthRange!.endDate, [], 'franchise', stores, organizationId!) : null
      return license(main) + (fc ? license(fc) : 0)
    },
    enabled: !!organizationId && !!prevMonthRange && stores.length > 0,
    retry: false,
    staleTime: 5 * 60 * 1000,
  })
  const franchiseStoreNames = stores
    .filter(store => store.ownership_type === 'franchise')
    .map(store => store.short_name || store.name)

  // loadSalesData: 期間・フィルターを受け取り activeParams を更新 → React Query が再フェッチ
  const loadSalesData = useCallback(async (period: string, storeIds: string[], ownershipFilter?: 'corporate' | 'franchise') => {
    logger.log('📊 売上データ取得開始:', { period, storeIds, ownershipFilter })
    // 同一パラメータでの再読込（公演モーダル保存後の onDataRefresh 等）でも
    // 5分キャッシュを返さず必ず再取得する（P4 の refetchOnMount:false 対策）
    invalidateEverywhere(queryClient, ['sales-data'])
    setSelectedPeriod(period)

    const range = periodToDateRange(period, customStartDate, customEndDate)
    if (!range) {
      logger.warn('⚠️ カスタム期間が未設定です')
      return
    }

    // プリセット期間の場合は customStartDate/EndDate も更新
    if (period !== 'custom') {
      setCustomStartDate(range.startDate)
      setCustomEndDate(range.endDate)
    }

    setDateRange(range)
    setActiveParams({ startDate: range.startDate, endDate: range.endDate, storeIds, ownershipFilter })
  }, [customStartDate, customEndDate, queryClient])

  const error = organizationError ?? storesError ?? salesError ?? (!organizationLoading && !organizationId ? new Error('組織を確認できません。再ログインしてください。') : null)
  return {
    salesData: error ? null : salesData,
    franchiseSalesData: wantFranchise ? franchiseSalesData : null,
    franchiseStoreNames,
    prevMonthLicenseCost: error ? null : prevMonthLicenseCost,
    error,
    loading: organizationLoading || loading,
    stores,
    dateRange,
    selectedPeriod,
    customStartDate,
    customEndDate,
    setCustomStartDate,
    setCustomEndDate,
    loadSalesData
  }
}

// NOTE: フランチャイズ店舗のライセンス計算は @/lib/pricing.ts の
// getLicenseAmountForStore に統合しました。SELECT 漏れ防止のため
// SCENARIO_PRICING_COLUMNS 定数を SELECT に使うこと。

// 売上データ計算関数
export function calculateSalesData(
  events: Array<{ 
    id?: string;
    revenue?: number; 
    store_id: string; 
    scenario?: string; 
    scenario_master_id?: string; 
    date: string;
    current_participants?: number;
    gms?: string[];
    scenarios?: {
      duration?: number;
      license_amount?: number;
      gm_test_license_amount?: number;
      franchise_license_amount?: number;
      franchise_gm_test_license_amount?: number;
      gm_costs?: Array<{ role: string; reward: number; category?: 'normal' | 'gmtest' }>;
      production_costs?: Array<{ item: string; amount: number; startDate?: string; endDate?: string; status?: string }>;
      required_props?: Array<{ item: string; amount: number; startDate?: string; endDate?: string; status?: string }>;
    };
    category?: string;
  }>,
  stores: Store[],
  startDate: Date,
  endDate: Date,
  miscTransactions: Array<{
    id: string;
    date: string;
    type: 'income' | 'expense';
    category: string;
    amount: number;
    description?: string | null;
    scenario_id?: string | null;
    store_id?: string | null;
    schedule_event_id?: string | null;
  }>,
  settingsForDate: SalarySettingsResolver,
  staffByName: Map<string, string[]>,  // スタッフ名→担当店舗IDの配列
  staffById: Map<string, { stores: string[] | null }> = new Map(),  // スタッフID→担当店舗（担当表で ID 照合できた GM 用）
): SalesData {
  const totalRevenue = events.reduce((sum, event) => sum + (event.revenue || 0), 0)
  const totalEvents = events.length
  const averageRevenuePerEvent = totalEvents > 0 ? totalRevenue / totalEvents : 0

  // 公演単位で一度だけ計算し、全ての集計・明細で同じ費用を使用する。
  // 今日以降の公演も、売上（予約済みの金額）と同じく費用を見込みで入れる。
  // 以前は売上だけ入って費用が 0 円になり、月の途中で利益が多く見えていた。
  // GM 未配置の公演は estimateUnassigned で作品の GM 報酬（無ければ給与設定）から見積もる。
  const today = formatDateJST(new Date())
  const upcomingEvents = events.filter(event => event.date >= today)
  const upcomingEventCount = upcomingEvents.length
  const upcomingRevenue = upcomingEvents.reduce((sum, event) => sum + (event.revenue || 0), 0)
  const costs = new Map(events.map(event => {
    const store = stores.find(store => store.id === event.store_id)
    const scenario = event.scenarios
    const isGmTest = event.category === 'gmtest'
    const licenseCost = scenario ? getLicenseAmountForStore(
      scenario as ScenarioPricing, store?.ownership_type as StoreOwnershipType,
      isGmTest ? 'gmtest' : 'normal',
    ) : 0
    // GM の照合は担当表（ID）を正にする（#734）
    // 固定給の社員は固定費（社員1〜4）で数えるので、公演ごとのGM報酬には入れない（えいきち 12/30「ソラは固定額なので、現在二重加算されてる」）
    // 担当表で照合できた GM はスタッフIDで返るので、元の名前（gms の同じ位置）で固定給かを見る
    const identity = resolveGmCostIdentity(event as SalesEvent, staffById, staffByName)
    const originalNames = Array.isArray((event as SalesEvent).gms) ? (event as SalesEvent).gms! : []
    const unpaidNames = new Set(identity.gms.filter((key, index) => FIXED_SALARY_GM_NAMES.has(key) || FIXED_SALARY_GM_NAMES.has(originalNames[index] ?? '')))
    const gmCost = calculateEventGmCost({
      ...identity,
      unpaidNames,
      duration: scenario?.duration ?? 180, isGmTest, costs: scenario?.gm_costs ?? [],
      getSettings: () => settingsForDate(event.date), storeId: event.store_id,
      transportAllowance: store?.transport_allowance,
      estimateUnassigned: Boolean(scenario),
    })
    return [event, { licenseCost, gmCost }] as const
  }))
  const totalLicenseCost = [...costs.values()].reduce((sum, cost) => sum + cost.licenseCost, 0)
  const totalGmCost = [...costs.values()].reduce((sum, cost) => sum + cost.gmCost, 0)

  // 今日以降の公演は粗利に入れず「見込み」に分ける（えいきち 12/29「粗利に先にいれないで、見込みにして」）。
  // 満席（貸切を含む）の公演だけを見込みの利益に数え、満席でない公演は別に件数・金額だけ出す。
  const summarizeUpcoming = (list: typeof events): UpcomingSummary => list.reduce((acc, event) => {
    const cost = costs.get(event)!
    acc.count += 1
    acc.revenue += event.revenue || 0
    acc.licenseCost += cost.licenseCost
    acc.gmCost += cost.gmCost
    return acc
  }, { count: 0, revenue: 0, licenseCost: 0, gmCost: 0 })
  // 満席でも貸切でもない公演は、開催済みでも売上に数えない（えいきち 12/29「満席または貸切じゃないと売り上げ換算しない」）。
  // ただし開催済みの公演のライセンス料・GM報酬は実際に払うので支出に残す（GMテストなど売上の無い公演の報酬も消さない）。
  // 対象は売上のある公演（オープン公演など）。売上0円の社内の公演（GMテスト・MTG等）は数に入れない。
  const upcomingFull = summarizeUpcoming(upcomingEvents.filter(event => isEventFull(event as SalesEvent)))
  const upcomingNotFull = summarizeUpcoming(upcomingEvents.filter(event => !isEventFull(event as SalesEvent)))
  const heldNotFull = summarizeUpcoming(events.filter(event => event.date < today && !isEventFull(event as SalesEvent) && (event.revenue || 0) > 0))

  // 店舗別売上ランキング
  const storeRevenues = new Map<string, { 
    revenue: number; 
    events: number; 
    name: string; 
    id: string;
    licenseCost: number;
    gmCost: number;
    franchiseFee: number;
  }>()
  
  events.forEach(event => {
    const storeId = event.store_id
    const store = stores.find(s => s.id === storeId)
    const storeName = store?.name || '不明'

    if (!storeRevenues.has(storeId)) {
      // FC料金はループ後にまとめて算出する（percent 方式は店舗の合計売上が必要なため）。
      // ここでは 0 で初期化する。
      storeRevenues.set(storeId, {
        revenue: 0,
        events: 0,
        name: storeName,
        id: storeId,
        licenseCost: 0,
        gmCost: 0,
        franchiseFee: 0
      })
    }
    
    const storeData = storeRevenues.get(storeId)!
    storeData.revenue += event.revenue || 0
    storeData.events += 1

    const cost = costs.get(event)!
    storeData.licenseCost += cost.licenseCost
    storeData.gmCost += cost.gmCost
  })

  // 店舗別ランキング用の FC料金を算出（fixed=定額を1回計上 / percent=店舗の合計売上に対する割合）。
  // ループ後に行うのは percent 方式が店舗の合計売上を必要とするため。
  storeRevenues.forEach((storeData, storeId) => {
    const store = stores.find(s => s.id === storeId)
    storeData.franchiseFee = calcFranchiseFee(store as Store | undefined, storeData.revenue)
  })

  const storeRanking = Array.from(storeRevenues.values())
    .map(store => ({
      ...store,
      averageRevenue: store.events > 0 ? store.revenue / store.events : 0,
      netProfit: store.revenue - store.licenseCost - store.gmCost - store.franchiseFee
    }))
    .sort((a, b) => b.revenue - a.revenue)

  // シナリオ別売上ランキング
  const scenarioRevenues = new Map<string, { 
    revenue: number; 
    events: number; 
    title: string; 
    id: string;
    licenseCost: number;
    gmCost: number;
  }>()
  
  events.forEach(event => {
    const scenarioId = event.scenario_master_id || event.scenario || '不明'
    const scenarioTitle = event.scenario || '不明'
    
    if (!scenarioRevenues.has(scenarioId)) {
      scenarioRevenues.set(scenarioId, { 
        revenue: 0, 
        events: 0, 
        title: scenarioTitle, 
        id: scenarioId,
        licenseCost: 0,
        gmCost: 0
      })
    }
    
    const scenarioData = scenarioRevenues.get(scenarioId)!
    scenarioData.revenue += event.revenue || 0
    scenarioData.events += 1

    const cost = costs.get(event)!
    scenarioData.licenseCost += cost.licenseCost
    scenarioData.gmCost += cost.gmCost
  })

  const scenarioRanking = Array.from(scenarioRevenues.values())
    .map(scenario => ({
      ...scenario,
      averageRevenue: scenario.events > 0 ? scenario.revenue / scenario.events : 0,
      netProfit: scenario.revenue - scenario.licenseCost - scenario.gmCost
    }))
    .sort((a, b) => b.revenue - a.revenue)

  // チャート用の日別データ
  const dailyRevenues = new Map<string, { revenue: number; licenseCost: number; gmCost: number; netProfit: number }>()
  events.forEach(event => {
    const date = event.date
    const current = dailyRevenues.get(date) || { revenue: 0, licenseCost: 0, gmCost: 0, netProfit: 0 }
    
    current.revenue += event.revenue || 0
    
    const cost = costs.get(event)!
    current.licenseCost += cost.licenseCost
    current.gmCost += cost.gmCost

    current.netProfit = current.revenue - current.licenseCost - current.gmCost
    dailyRevenues.set(date, current)
  })

  const chartData = {
    labels: Array.from(dailyRevenues.keys()).sort(),
    datasets: [{
      label: '売上',
      data: Array.from(dailyRevenues.keys()).sort().map(date => dailyRevenues.get(date)?.revenue || 0),
      borderColor: 'rgb(75, 192, 192)',
      backgroundColor: 'rgba(75, 192, 192, 0.2)',
      tension: 0.1
    }]
  }

  // 実施公演リスト用のデータを作成
  const eventList = events.map(event => {
    const scenario = event.scenarios
    const { licenseCost, gmCost } = costs.get(event)!
    const eventStore = stores.find(s => s.id === event.store_id)

    // フランチャイズ店舗の場合、公演ごとのFC料金を取得
    // fixed=公演ごとの定額 / percent=当該公演売上に対する割合
    const franchiseFee = calcFranchiseFee(eventStore, event.revenue || 0)

    const netProfit = (event.revenue || 0) - licenseCost - gmCost - franchiseFee

    // 開始時間から終了時間を計算（シナリオのdurationを使用）
    const startTime = (event as SalesEvent).start_time || '10:00'
    let endTime = (event as SalesEvent).end_time || ''
    
    // end_timeが設定されていない場合、durationから計算
    if (!endTime && scenario?.duration && startTime) {
      const [startHour, startMinute] = startTime.split(':').map(Number)
      const startMinutes = startHour * 60 + startMinute
      const endMinutes = startMinutes + (scenario.duration * 60)
      const endHour = Math.floor(endMinutes / 60) % 24
      const endMin = endMinutes % 60
      endTime = `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}`
    }
    
    if (!endTime) {
      endTime = startTime // フォールバック
    }

    return {
      id: event.id || `${event.date}-${event.store_id}-${event.scenario}`,
      date: event.date,
      store_id: event.store_id,
      organization_id: (event as any).organization_id,
      store_name: eventStore?.name || '不明',
      scenario_master_id: event.scenario_master_id,
      scenario_title: event.scenario || '不明',
      start_time: startTime,
      end_time: endTime,
      gms: (event as SalesEvent).gms || [],
      gm_roles: (event as SalesEvent).gm_roles || {}, // GM役割を追加
      venue_rental_fee: (event as SalesEvent).venue_rental_fee, // 場所貸し公演料金
      revenue: event.revenue || 0,
      license_cost: licenseCost,
      gm_cost: gmCost,
      franchise_fee: franchiseFee,
      net_profit: netProfit,
      participant_count: (event as SalesEvent).actual_participants || event.current_participants || 0,
      max_participants: (event as SalesEvent).max_participants || (event as SalesEvent).capacity || 8,
      category: event.category,
      has_demo_participant: (event as SalesEvent).has_demo_participant || false
    }
  }).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()) // 古い日付順でソート

  // 固定費の計算（期間内の各店舗の固定費を計算）
  let totalFixedCost = 0
  const fixedCostBreakdown: Array<{ item: string; amount: number; store: string }> = []
  
  // 期間内に含まれるカレンダー月数を計算
  const startMonth = startDate.getMonth()
  const endMonth = endDate.getMonth()
  const startYear = startDate.getFullYear()
  const endYear = endDate.getFullYear()
  const monthCount = (endYear - startYear) * 12 + (endMonth - startMonth) + 1
  
  stores.forEach(store => {
    if (store.fixed_costs && Array.isArray(store.fixed_costs)) {
      store.fixed_costs.forEach((cost) => {
        // アクティブな固定費のみ計算
        const status = getFixedCostStatus(cost, startDate, endDate)
        if (status === 'active' || status === 'partial') {
          let amount = 0
          
          if (cost.frequency === 'monthly') {
            amount = cost.amount * monthCount
          } else if (cost.frequency === 'yearly') {
            amount = cost.amount * (monthCount / 12)
          } else if (cost.frequency === 'one-time') {
            // 一過性の費用が期間内に含まれるかチェック
            if (cost.startDate) {
              const costDate = new Date(cost.startDate)
              if (costDate >= startDate && costDate <= endDate) {
                amount = cost.amount
              }
            }
          }
          
          if (amount > 0) {
            totalFixedCost += amount
            fixedCostBreakdown.push({
              item: cost.item,
              amount,
              store: store.short_name || store.name
            })
          }
        }
      })
    }
  })

  // 制作費と必要道具の計算（発生月ベース）
  let totalProductionCost = 0
  let totalPropsCost = 0
  const productionCostBreakdown: Array<{ 
    id?: string; 
    item: string; 
    amount: number; 
    scenario: string;
    date?: string;
    store_id?: string | null;
    scenario_id?: string | null;
    isEditable?: boolean;
  }> = []
  const propsCostBreakdown: Array<{ item: string; amount: number; scenario: string }> = []

  // 重複チェック用のSet（同じシナリオ・同じ項目の重複計上を防ぐ）
  const processedProductionCosts = new Set<string>()
  const processedPropsCosts = new Set<string>()

  events.forEach(event => {
    const scenario = event.scenarios
    if (!scenario) return

    // 制作費の計算
    if (scenario.production_costs && Array.isArray(scenario.production_costs)) {
      scenario.production_costs.forEach((cost) => {
        // アクティブな制作費のみ計算
        if (cost.status === 'active' && cost.startDate) {
          const costDate = new Date(cost.startDate)
          const costYear = costDate.getFullYear()
          const costMonth = costDate.getMonth()
          
          // 発生月が期間内に含まれるかチェック
          const isInPeriod = 
            (costYear > startYear || (costYear === startYear && costMonth >= startMonth)) &&
            (costYear < endYear || (costYear === endYear && costMonth <= endMonth))
          
          if (isInPeriod) {
            const key = `${event.scenario_master_id}-${cost.item}-${cost.startDate}`
            if (!processedProductionCosts.has(key)) {
              processedProductionCosts.add(key)
              totalProductionCost += cost.amount
              productionCostBreakdown.push({
                item: cost.item,
                amount: cost.amount,
                scenario: event.scenario || '不明'
              })
            }
          }
        }
      })
    }

    // 必要道具の計算
    if (scenario.required_props && Array.isArray(scenario.required_props)) {
      scenario.required_props.forEach((prop) => {
        // アクティブな道具費用のみ計算
        if (prop.status === 'active' && prop.startDate) {
          const propDate = new Date(prop.startDate)
          const propYear = propDate.getFullYear()
          const propMonth = propDate.getMonth()
          
          // 発生月が期間内に含まれるかチェック
          const isInPeriod = 
            (propYear > startYear || (propYear === startYear && propMonth >= startMonth)) &&
            (propYear < endYear || (propYear === endYear && propMonth <= endMonth))
          
          if (isInPeriod) {
            const key = `${event.scenario_master_id}-${prop.item}-${prop.startDate}`
            if (!processedPropsCosts.has(key)) {
              processedPropsCosts.add(key)
              totalPropsCost += prop.amount
              propsCostBreakdown.push({
                item: prop.item,
                amount: prop.amount,
                scenario: event.scenario || '不明'
              })
            }
          }
        }
      })
    }
  })

  // F-1: 雑収支データを振り分ける。
  //  ・type='expense' かつ category='制作費' → 従来どおり制作費パス
  //    （ProductionCostDialog の「クリックして追加」で入る既存フロー。壊さない）
  //  ・それ以外（income 全部・制作費以外の expense）→ 収支調整パス
  //    （F-1。totalAdjustmentIncome/Expense・adjustmentEntries へ）
  let totalAdjustmentIncome = 0
  let totalAdjustmentExpense = 0
  const adjustmentEntries: SalesData['adjustmentEntries'] = []
  if (miscTransactions && miscTransactions.length > 0) {
    // シナリオIDからシナリオ名へのマップ（制作費パスの scenario 名解決用）
    const scenarioMap = new Map<string, string>()
    events.forEach(event => {
      if (event.scenario_master_id && event.scenario) {
        scenarioMap.set(event.scenario_master_id, event.scenario)
      }
    })

    miscTransactions.forEach(transaction => {
      const isProductionCost = transaction.type === 'expense' && transaction.category === '制作費'

      if (isProductionCost) {
        // 制作費パス: 旧コードと同じく発生月ベースで期間判定し productionCost に加算する
        const transactionDate = new Date(transaction.date)
        const transYear = transactionDate.getFullYear()
        const transMonth = transactionDate.getMonth()
        const isInPeriod =
          (transYear > startYear || (transYear === startYear && transMonth >= startMonth)) &&
          (transYear < endYear || (transYear === endYear && transMonth <= endMonth))
        if (!isInPeriod) return

        const key = `misc-${transaction.id}`
        if (!processedProductionCosts.has(key)) {
          processedProductionCosts.add(key)
          totalProductionCost += transaction.amount
          productionCostBreakdown.push({
            id: transaction.id,
            item: transaction.category,
            amount: transaction.amount,
            scenario: transaction.scenario_id ? (scenarioMap.get(transaction.scenario_id) || '不明') : '共通',
            date: transaction.date,
            store_id: transaction.store_id,
            scenario_id: transaction.scenario_id,
            isEditable: true  // miscTransactionsから追加されたものは編集可能
          })
        }
        return
      }

      // 調整パス: 集計期間（startDate〜endDate）の実日付範囲で判定
      const transactionDate = new Date(transaction.date + 'T00:00:00+09:00')
      const isInPeriod = transactionDate >= startDate && transactionDate <= endDate
      if (!isInPeriod) return

      if (transaction.type === 'income') {
        totalAdjustmentIncome += transaction.amount
      } else {
        totalAdjustmentExpense += transaction.amount
      }
      adjustmentEntries.push({
        id: transaction.id,
        date: transaction.date,
        type: transaction.type,
        amount: transaction.amount,
        category: transaction.category,
        description: transaction.description ?? null,
        schedule_event_id: transaction.schedule_event_id ?? null,
        store_id: transaction.store_id ?? null,
      })
    })
    adjustmentEntries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
  }

  // FC料金の計算（各公演のfranchise_feeを合計）
  const totalFcCost = eventList.reduce((sum, event) => sum + (event.franchise_fee || 0), 0)

  // F-1: 総売上に調整収入を加算する。
  // totalRevenue は「予約由来分（reservationRevenue）＋ 調整分（totalAdjustmentIncome）」。
  // 調整が 0 件なら totalAdjustmentIncome=0 で従来と完全一致する。
  const reservationRevenue = totalRevenue
  const totalRevenueWithAdjustment = reservationRevenue + totalAdjustmentIncome

  // 変動費の計算（ライセンス費用 + GM給与 + FC料金 + 制作費 + 道具費用 + 調整支出）
  // 制作費は misc 混入を外したので純粋なシナリオ制作費のみ。
  const totalVariableCost = totalLicenseCost + totalGmCost + totalFcCost + totalProductionCost + totalPropsCost + totalAdjustmentExpense
  const variableCostBreakdown = [
    { category: 'ライセンス料', amount: totalLicenseCost },
    { category: 'GM報酬', amount: totalGmCost },
    ...(totalFcCost > 0 ? [{ category: 'FC料金', amount: totalFcCost }] : []),
    { category: '制作費', amount: totalProductionCost },
    { category: '必要道具', amount: totalPropsCost },
    ...(totalAdjustmentExpense > 0 ? [{ category: 'その他支出（調整）', amount: totalAdjustmentExpense }] : [])
  ]

  // 純利益の再計算（総売上＝調整込み、固定費も含める）。今日以降の公演は売上も費用も入れない。開催済みで満席でも貸切でもない公演は売上だけ入れない
  const upcomingLicenseCost = upcomingFull.licenseCost + upcomingNotFull.licenseCost
  const upcomingGmCost = upcomingFull.gmCost + upcomingNotFull.gmCost
  const heldRevenue = totalRevenueWithAdjustment - upcomingRevenue - heldNotFull.revenue
  const heldLicenseCost = totalLicenseCost - upcomingLicenseCost
  const heldGmCost = totalGmCost - upcomingGmCost
  const heldVariableCost = totalVariableCost - upcomingLicenseCost - upcomingGmCost
  const netProfitWithFixedCost = heldRevenue - heldVariableCost - totalFixedCost

  return {
    totalRevenue: totalRevenueWithAdjustment,
    totalEvents,
    averageRevenuePerEvent,
    upcomingEventCount,
    upcomingRevenue,
    upcomingFull,
    upcomingNotFull,
    heldNotFull,
    heldRevenue,
    heldLicenseCost,
    heldGmCost,
    heldVariableCost,
    totalLicenseCost,
    totalGmCost,
    totalProductionCost,
    totalPropsCost,
    totalFcCost,
    totalFixedCost,
    fixedCostBreakdown,
    productionCostBreakdown,
    propsCostBreakdown,
    totalVariableCost,
    variableCostBreakdown,
    totalAdjustmentIncome,
    totalAdjustmentExpense,
    adjustmentEntries,
    netProfit: netProfitWithFixedCost,
    storeRanking,
    scenarioRanking,
    chartData,
    eventList
  }
}

/**
 * 固定費のステータスを判定（期間内で有効かどうか）
 */
function getFixedCostStatus(
  cost: any,
  periodStart: Date,
  periodEnd: Date
): 'active' | 'partial' | 'inactive' {
  // 日付指定がない場合は常にアクティブ
  if (!cost.startDate && !cost.endDate) {
    return 'active'
  }
  
  const start = cost.startDate ? new Date(cost.startDate) : null
  const end = cost.endDate ? new Date(cost.endDate) : null
  
  // 終了日が期間開始前、または開始日が期間終了後なら inactive
  if ((end && end < periodStart) || (start && start > periodEnd)) {
    return 'inactive'
  }
  
  // 期間と重複している場合は active または partial
  return 'active'
}
