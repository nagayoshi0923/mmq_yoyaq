import React from 'react'
import { TrendingUp, Store, CreditCard, DollarSign, Wrench, Plus, CalendarClock } from 'lucide-react'
import { StatCard } from '@/components/patterns/stat'
import { devDb } from '@/components/ui/DevField'
import { formatJstYmd } from '@/utils/jstDate'

interface Store {
  id: string
  name: string
}

type UpcomingSummary = { count: number; revenue: number; licenseCost: number; gmCost: number }

interface SummaryCardsProps {
  totalRevenue: number
  averageRevenue: number
  totalEvents: number
  // 今日以降の公演（売上・費用とも見込み）。0 のときは表示しない
  upcomingEventCount?: number
  upcomingRevenue?: number
  // 今日以降の公演の内訳（満席＝見込みの利益に数える／満席でない＝件数と金額だけ）
  upcomingFull?: UpcomingSummary
  upcomingNotFull?: UpcomingSummary
  // 開催済みで満席でも貸切でもない公演（売上に数えない）
  heldNotFull?: UpcomingSummary
  // 開催済み（昨日まで）の分。未指定なら全体の値を使う
  heldRevenue?: number
  heldLicenseCost?: number
  heldGmCost?: number
  heldVariableCost?: number
  storeCount: number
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
    id?: string
    item: string
    amount: number
    scenario: string
    date?: string
    store_id?: string | null
    scenario_id?: string | null
    isEditable?: boolean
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
  // F-1: 調整収入（総売上のうち調整由来分）。0 のときは sub に何も出さない
  totalAdjustmentIncome?: number
  // F-1: 調整支出合計（制作費・調整カードの費用計上分に含める）
  totalAdjustmentExpense?: number
  // F-1: 収支調整エントリ（制作費・調整カードのリストに合流表示する）
  adjustmentEntries?: Array<{
    id: string
    date: string
    type: 'income' | 'expense'
    amount: number
    category: string
    description?: string | null
    schedule_event_id?: string | null
    store_id?: string | null
  }>
  netProfit: number
  // 制作費・調整カードクリック時（追加）のコールバック（オプション）
  onProductionCostClick?: () => void
  // 制作費項目編集時のコールバック
  onProductionCostEdit?: (item: {
    id: string
    date: string
    category: string
    amount: number
    store_id?: string | null
    scenario_id?: string | null
  }) => void
  // 収支調整エントリ編集時のコールバック
  onAdjustmentEdit?: (entry: {
    id: string
    date: string
    type: 'income' | 'expense'
    amount: number
    category: string
    description?: string | null
    schedule_event_id?: string | null
    store_id?: string | null
  }) => void
}

const formatCurrency = (amount: number): string => {
  return new Intl.NumberFormat('ja-JP', {
    style: 'currency',
    currency: 'JPY',
    minimumFractionDigits: 0
  }).format(amount)
}

const ItemRows: React.FC<{ items: Array<[string, number]> }> = ({ items }) => (
  <div className="space-y-0.5">
    {items.map(([label, amount]) => (
      <div key={label} className="flex justify-between gap-2 py-0.5 border-b border-border/40 last:border-0">
        <span className="truncate">{label}</span>
        <span className="flex-shrink-0 tabular-nums">{formatCurrency(amount)}</span>
      </div>
    ))}
  </div>
)

const EMPTY_UPCOMING: UpcomingSummary = { count: 0, revenue: 0, licenseCost: 0, gmCost: 0 }

const SummaryCardsBase: React.FC<SummaryCardsProps> = ({
  totalRevenue,
  totalEvents,
  upcomingEventCount = 0,
  upcomingFull = EMPTY_UPCOMING,
  upcomingNotFull = EMPTY_UPCOMING,
  heldNotFull = EMPTY_UPCOMING,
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
  totalAdjustmentIncome = 0,
  totalAdjustmentExpense = 0,
  adjustmentEntries = [],
  netProfit,
  onProductionCostClick,
  onProductionCostEdit,
  onAdjustmentEdit
}) => {
  // 開催済み（昨日まで）の分。今日以降の公演は粗利に入れず、下の「見込み」に分ける
  const revenue = heldRevenue ?? totalRevenue
  const licenseCost = heldLicenseCost ?? totalLicenseCost
  const gmCost = heldGmCost ?? totalGmCost
  const variableCost = heldVariableCost ?? totalVariableCost
  const heldEvents = totalEvents - upcomingEventCount - heldNotFull.count
  const totalExpenses = variableCost + totalFixedCost
  // 制作費・調整カードの value（費用計上分の合計）。調整収入は売上側
  const productionAdjustmentTotal = totalProductionCost + totalPropsCost + totalAdjustmentExpense
  const fullProfit = upcomingFull.revenue - upcomingFull.licenseCost - upcomingFull.gmCost

  const variableItems: Array<[string, number]> = [
    ['ライセンス料', licenseCost],
    ['GM報酬', gmCost],
    ...(totalFcCost > 0 ? [['FC料金', totalFcCost] as [string, number]] : []),
    ...(productionAdjustmentTotal > 0 ? [['制作費・調整', productionAdjustmentTotal] as [string, number]] : []),
  ]
  const fixedItems = Object.entries(fixedCostBreakdown.reduce((acc, item) => {
    acc[item.item] = (acc[item.item] || 0) + item.amount
    return acc
  }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1])

  return (
    <div className="space-y-2 sm:space-y-3 md:space-y-4">
      {/* 第1行: 開催済みの売上・支出・粗利 */}
      <div className="grid gap-2 md:gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-3">
        <StatCard
          label="売上（開催済み・満席か貸切）"
          icon={TrendingUp}
          value={<span {...devDb('reservations.sum(total_amount)')}>{formatCurrency(revenue)}</span>}
          sub={
            <>
              <span {...devDb('schedule_events.count()')}>{heldEvents}公演</span>
              {heldEvents > 0 && <> ・ 平均 {formatCurrency((revenue - totalAdjustmentIncome) / heldEvents)}</>}
              {totalAdjustmentIncome > 0 && (
                <>
                  <br />
                  うち調整 +{formatCurrency(totalAdjustmentIncome)}
                </>
              )}
            </>
          }
        />

        <StatCard
          label="支出（開催済み）"
          icon={CreditCard}
          value={<span {...devDb('calc:total_expenses')}>{formatCurrency(totalExpenses)}</span>}
          sub={<span className="break-words">変動費 {formatCurrency(variableCost)} ＋ 固定費 {formatCurrency(totalFixedCost)}</span>}
        />

        <StatCard
          className="sm:col-span-2 md:col-span-1"
          label="粗利益（開催済み）"
          icon={DollarSign}
          tone={netProfit >= 0 ? 'success' : 'default'}
          value={<span {...devDb('calc:net_profit')}>{formatCurrency(netProfit)}</span>}
          sub={
            <>
              利益率 <span {...devDb('calc:profit_rate')}>{revenue > 0 ? ((netProfit / revenue) * 100).toFixed(1) : 0}%</span>
              <br />
              <span className="text-[10px] text-muted-foreground">満席か貸切の開催済み公演だけ。今日以降の公演は下の見込みへ。固定費は月額の満額です。</span>
            </>
          }
        />
      </div>

      {/* 第2行: 今日以降の見込み（粗利には入れない） */}
      {upcomingEventCount > 0 && (
        <StatCard
          label="今日以降の見込み（粗利には入れていません）"
          icon={CalendarClock}
          value={formatCurrency(fullProfit)}
          sub={
            <div className="space-y-1">
              <div>
                満席の {upcomingFull.count}公演：売上 {formatCurrency(upcomingFull.revenue)} − ライセンス料 {formatCurrency(upcomingFull.licenseCost)} − GM報酬 {formatCurrency(upcomingFull.gmCost)}
              </div>
              <div>
                満席の公演まで終わったときの粗利：{formatCurrency(netProfit + fullProfit)}
              </div>
            </div>
          }
        />
      )}

      {/* 満席でも貸切でもない公演（売上に数えない） */}
      {(heldNotFull.count > 0 || upcomingNotFull.count > 0) && (
        <div className="rounded-xl border border-dashed px-4 py-3 text-xs text-muted-foreground space-y-0.5">
          <p className="font-medium text-foreground">満席でも貸切でもない公演は売上に数えていません</p>
          {heldNotFull.count > 0 && (
            <p>
              開催済み {heldNotFull.count}公演：予約の金額 {formatCurrency(heldNotFull.revenue)} は売上に入れていません。
              この公演のライセンス料 {formatCurrency(heldNotFull.licenseCost)}・GM報酬 {formatCurrency(heldNotFull.gmCost)} は実際に払うので支出に入れています。
            </p>
          )}
          {upcomingNotFull.count > 0 && (
            <p>今日以降 {upcomingNotFull.count}公演：予約済み {formatCurrency(upcomingNotFull.revenue)}（売上・費用とも見込みに入れていません）</p>
          )}
        </div>
      )}

      {/* 第3行: 内訳（変動費・固定費）と制作費・調整の入力 */}
      <div className="grid gap-2 md:gap-4 grid-cols-1 md:grid-cols-3">
        <StatCard
          label="変動費（開催済み）"
          icon={CreditCard}
          value={formatCurrency(variableCost)}
          sub={<ItemRows items={variableItems} />}
        />

        <StatCard
          label="固定費"
          icon={Store}
          value={formatCurrency(totalFixedCost)}
          sub={fixedItems.length > 0 ? <ItemRows items={fixedItems} /> : '登録なし'}
        />

        <StatCard
          label="制作費・調整"
          icon={onProductionCostClick ? Plus : Wrench}
          onClick={onProductionCostClick}
          value={formatCurrency(productionAdjustmentTotal)}
          sub={
            <>
              {(productionCostBreakdown.length > 0 || propsCostBreakdown.length > 0 || adjustmentEntries.length > 0) && (
                <div className="space-y-0.5 max-h-40 overflow-y-auto">
                  {productionCostBreakdown.map((item, index) => (
                    <div
                      key={`prod-${index}`}
                      className={`flex justify-between gap-1 py-0.5 ${item.isEditable && onProductionCostEdit ? 'cursor-pointer hover:bg-orange-100 rounded px-1 -mx-1' : ''}`}
                      onClick={(e) => {
                        if (item.isEditable && item.id && item.date && onProductionCostEdit) {
                          e.stopPropagation()
                          onProductionCostEdit({
                            id: item.id,
                            date: item.date,
                            category: item.item,
                            amount: item.amount,
                            store_id: item.store_id,
                            scenario_id: item.scenario_id
                          })
                        }
                      }}
                    >
                      <span className="truncate">{item.scenario} / {item.item}</span>
                      <span className="whitespace-nowrap flex-shrink-0">{formatCurrency(item.amount)}</span>
                    </div>
                  ))}
                  {propsCostBreakdown.map((item, index) => (
                    <div key={`prop-${index}`} className="flex justify-between gap-1 py-0.5">
                      <span className="truncate">{item.scenario} / {item.item}</span>
                      <span className="whitespace-nowrap flex-shrink-0">{formatCurrency(item.amount)}</span>
                    </div>
                  ))}
                  {adjustmentEntries.map((entry) => {
                    const isIncome = entry.type === 'income'
                    const label = entry.description || entry.category
                    return (
                      <div
                        key={`adj-${entry.id}`}
                        className={`flex justify-between gap-1 py-0.5 ${onAdjustmentEdit ? 'cursor-pointer hover:bg-orange-100 rounded px-1 -mx-1' : ''}`}
                        onClick={(e) => {
                          if (onAdjustmentEdit) {
                            e.stopPropagation()
                            onAdjustmentEdit(entry)
                          }
                        }}
                      >
                        <span className="truncate">{formatJstYmd(entry.date)} {label}</span>
                        <span className={`whitespace-nowrap flex-shrink-0 ${isIncome ? 'text-green-600' : ''}`}>
                          {isIncome ? `+${formatCurrency(entry.amount)}` : formatCurrency(entry.amount)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
              {productionCostBreakdown.length === 0 && propsCostBreakdown.length === 0 && adjustmentEntries.length === 0 && (
                <span>{onProductionCostClick ? 'クリックして追加' : '制作費なし'}</span>
              )}
              {totalAdjustmentIncome > 0 && (
                <div className="mt-0.5 text-muted-foreground">
                  収入 +{formatCurrency(totalAdjustmentIncome)} は売上に計上
                </div>
              )}
            </>
          }
        />
      </div>
    </div>
  )
}

// React.memoでメモ化してエクスポート
export const SummaryCards = React.memo(SummaryCardsBase)
