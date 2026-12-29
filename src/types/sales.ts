export interface SalesData {
  totalRevenue: number
  totalEvents: number
  averageRevenuePerEvent: number
  /** 今日以降（JST）の公演数。売上・費用とも見込みで含まれる */
  upcomingEventCount?: number
  /** 今日以降の公演の売上（予約済み分） */
  upcomingRevenue?: number
  /** 今日以降で満席（貸切含む）の公演。見込みの利益に数える */
  upcomingFull?: { count: number; revenue: number; licenseCost: number; gmCost: number }
  /** 今日以降で満席でない公演。粗利にも見込みの利益にも入れず、件数と金額だけ出す */
  upcomingNotFull?: { count: number; revenue: number; licenseCost: number; gmCost: number }
  /** 開催済みで満席でも貸切でもない、売上のある公演。売上に数えない（費用は実際に払うので支出に残す） */
  heldNotFull?: { count: number; revenue: number; licenseCost: number; gmCost: number }
  /** 開催済み（昨日まで）で満席か貸切の公演の売上（調整込み）。粗利はこれから計算する */
  heldRevenue?: number
  heldLicenseCost?: number
  heldGmCost?: number
  /** 開催済み分の変動費（今日以降の公演のライセンス料・GM報酬を除く） */
  heldVariableCost?: number
  totalLicenseCost: number
  totalGmCost: number
  totalProductionCost: number
  totalPropsCost: number
  totalFcCost: number
  totalFixedCost: number
  fixedCostBreakdown: Array<{
    item: string
    amount: number
    store: string
  }>
  productionCostBreakdown: Array<{
    id?: string  // miscTransactionsから追加されたもののみ
    item: string
    amount: number
    scenario: string
    date?: string
    store_id?: string | null
    scenario_id?: string | null
    isEditable?: boolean  // 編集可能かどうか
  }>
  propsCostBreakdown: Array<{
    item: string
    amount: number
    scenario: string
  }>
  totalVariableCost: number
  variableCostBreakdown: Array<{
    category: string
    amount: number
  }>
  // F-1: 収支調整（miscellaneous_transactions を調整エントリとして使う）
  totalAdjustmentIncome: number   // 調整収入合計（総売上に加算される分）
  totalAdjustmentExpense: number  // 調整支出合計（変動費に加算される分）
  adjustmentEntries: Array<{
    id: string
    date: string
    type: 'income' | 'expense'
    amount: number
    category: string
    description?: string | null
    schedule_event_id?: string | null
    store_id?: string | null
  }>
  /** 粗利益（開催済みの公演だけ。今日以降の公演は見込みに分ける） */
  netProfit: number
  storeRanking: Array<{
    id: string
    name: string
    revenue: number
    events: number
    averageRevenue: number
    licenseCost: number
    gmCost: number
    franchiseFee?: number
    netProfit: number
  }>
  scenarioRanking: Array<{
    id: string
    title: string
    revenue: number
    events: number
    averageRevenue: number
    licenseCost: number
    gmCost: number
    netProfit: number
  }>
  chartData: {
    labels: string[]
    datasets: Array<{
      label: string
      data: number[]
      borderColor: string
      backgroundColor: string
      tension: number
    }>
  }
  eventList: Array<{
    id: string
    date: string
    store_id?: string
    store_name: string
    scenario_master_id?: string
    scenario_title: string
    start_time?: string
    end_time?: string
    gms?: string[]
    gm_roles?: Record<string, string>
    venue_rental_fee?: number
    revenue: number
    license_cost: number
    gm_cost: number
    net_profit: number
    participant_count: number
    max_participants?: number
    category?: string
    has_demo_participant?: boolean
  }>
  // 月別売上推移（エクスポート用）
  monthlyRevenue?: Array<{
    month: string
    revenue: number
    events: number
  }>
}

// 顧客関連の型定義
