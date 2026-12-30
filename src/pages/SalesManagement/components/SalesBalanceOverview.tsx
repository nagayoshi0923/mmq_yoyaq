import React, { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { devDb } from '@/components/ui/DevField'
import { actualsFreshnessText, monthlyActualExpensesApi, type ActualKind, type MonthlyActualExpense } from '@/lib/api/monthlyActualExpensesApi'
import { formatJstDateTime } from '@/utils/jstDate'
import { logger } from '@/utils/logger'
import { formatJstYmd } from '@/utils/jstDate'
import type { SalesData } from '@/types/sales'
import { ActualExpensesDialog } from './ActualExpensesSection'
import { isWholeMonths, monthsInRange } from '../utils/actualExpenses'
import { EXPENSE_GROUPS, EXPENSE_SECTIONS, PRODUCTION_ROW_CLASS, buildExpenseComparison, expenseGroupOf, isProductionCategory, orderByExpenseGroup, splitIncomeByPerformance, sumByCategory } from '../utils/balanceOverview'

const yenFormat = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 0 })
const yen = (amount: number) => `¥${yenFormat.format(Math.round(amount))}`
const signedYen = (amount: number) => `${amount > 0 ? '+' : amount < 0 ? '−' : '±'}${yen(Math.abs(amount))}`
const monthLabel = (month: string) => `${Number(month.slice(0, 4))}年${Number(month.slice(5, 7))}月`

type ProductionEditItem = { id: string; date: string; category: string; amount: number; store_id?: string | null; scenario_id?: string | null }
type AdjustmentEntry = NonNullable<SalesData['adjustmentEntries']>[number]

interface SalesBalanceOverviewProps {
  salesData: SalesData
  /** 収支の比較用のフランチャイズ店の分（実際の入金に入っているので、計算上にも足して比べる） */
  franchiseSalesData?: SalesData | null
  franchiseStoreNames?: string[]
  /** 前の月の公演から計算したライセンス料（1か月だけ見ているとき） */
  prevMonthLicenseCost?: number | null
  dateRange: { startDate: string; endDate: string }
  /** 実際の入金・支出（組織の管理者だけ）を出すか。FC専用の画面では出さない */
  showActual: boolean
  /** 店舗で絞り込んでいるか（実績は組織全体の金額なので比べない） */
  isStoreFiltered: boolean
  onProductionCostClick?: () => void
  onProductionCostEdit?: (item: ProductionEditItem) => void
  onAdjustmentEdit?: (entry: AdjustmentEntry) => void
}

const Row: React.FC<{ label: React.ReactNode; value: React.ReactNode; strong?: boolean; muted?: boolean }> = ({ label, value, strong, muted }) => (
  <div className={`flex justify-between gap-3 py-1 ${strong ? 'font-semibold' : ''} ${muted ? 'text-muted-foreground' : ''}`}>
    <span className="min-w-0">{label}</span>
    <span className="whitespace-nowrap tabular-nums">{value}</span>
  </div>
)

const ColumnCard: React.FC<{ title: string; total: React.ReactNode; children: React.ReactNode }> = ({ title, total, children }) => (
  <Card className="shadow-none border rounded-2xl">
    <CardContent className="p-4 space-y-4">
      <div className="flex items-baseline justify-between gap-2 border-b pb-2">
        <h3 className="text-base font-semibold">{title}</h3>
        <span className="text-lg font-bold tabular-nums">{total}</span>
      </div>
      {children}
    </CardContent>
  </Card>
)

const SubHeading: React.FC<{ children: React.ReactNode; action?: React.ReactNode }> = ({ children, action }) => (
  <div className="flex items-center justify-between gap-2">
    <p className="text-xs font-medium text-muted-foreground">{children}</p>
    {action}
  </div>
)

/**
 * 売上ページの概要（2列）: 左に収入、右に支出。上に差し引き（実際と計算上）。
 * 計算上 = 公演から計算した数字（開催済みで満席か貸切の公演）。実際 = 月ごとに入れた入金・支出（管理者だけ）。
 * 今日以降の公演は下の「見込み」に分け、粗利にも実績にも入れない。
 */
export const SalesBalanceOverview: React.FC<SalesBalanceOverviewProps> = ({
  salesData, franchiseSalesData, franchiseStoreNames = [], prevMonthLicenseCost = null, dateRange, showActual, isStoreFiltered, onProductionCostClick, onProductionCostEdit, onAdjustmentEdit,
}) => {
  const { startDate, endDate } = dateRange
  const months = useMemo(() => monthsInRange(startDate, endDate), [startDate, endDate])
  const [dialogKind, setDialogKind] = useState<ActualKind | null>(null)

  const { data: rows = [], isLoading, error } = useQuery<MonthlyActualExpense[]>({
    queryKey: ['monthly-actual-expenses', startDate, endDate],
    queryFn: () => monthlyActualExpensesApi.list(startDate, endDate),
    enabled: showActual && Boolean(startDate && endDate),
    retry: false,
    staleTime: 60 * 1000,
  })
  if (error) logger.warn('実際の入金・支出を読めません', error)
  // 管理者以外は RPC が断る。そのときは計算上の数字だけ出す
  const actualAvailable = showActual && !error

  // ---- 計算上（開催済み・満席か貸切） ----
  const upcomingFull = salesData.upcomingFull ?? { count: 0, revenue: 0, licenseCost: 0, gmCost: 0 }
  const upcomingNotFull = salesData.upcomingNotFull ?? { count: 0, revenue: 0, licenseCost: 0, gmCost: 0 }
  const heldNotFull = salesData.heldNotFull ?? { count: 0, revenue: 0, licenseCost: 0, gmCost: 0 }
  const directRevenue = salesData.heldRevenue ?? salesData.totalRevenue
  const adjustmentIncome = salesData.totalAdjustmentIncome ?? 0
  const adjustmentExpense = salesData.totalAdjustmentExpense ?? 0
  const heldEvents = salesData.totalEvents - (salesData.upcomingEventCount ?? 0) - heldNotFull.count
  const licenseCost = salesData.heldLicenseCost ?? salesData.totalLicenseCost
  const gmCost = salesData.heldGmCost ?? salesData.totalGmCost
  const productionTotal = salesData.totalProductionCost + salesData.totalPropsCost + adjustmentExpense
  const variableCost = salesData.heldVariableCost ?? salesData.totalVariableCost
  const directCalcExpenses = variableCost + salesData.totalFixedCost
  // フランチャイズ店（大宮など）: 実際の入金・支出は会社全体なので、比べるときは計算上にも足す（えいきち 12/30「入れる」）
  const franchise = actualAvailable && !isStoreFiltered && franchiseSalesData ? franchiseSalesData : null
  const franchiseHeldNotFull = franchise?.heldNotFull ?? { count: 0, revenue: 0, licenseCost: 0, gmCost: 0 }
  const franchiseRevenue = franchise ? (franchise.heldRevenue ?? franchise.totalRevenue) : 0
  const franchiseCost = franchise ? (franchise.heldVariableCost ?? franchise.totalVariableCost) + franchise.totalFixedCost : 0
  const franchiseEvents = franchise ? franchise.totalEvents - (franchise.upcomingEventCount ?? 0) - franchiseHeldNotFull.count : 0
  const franchiseLabel = `フランチャイズ店${franchiseStoreNames.length > 0 ? `（${franchiseStoreNames.join('・')}）` : ''}`
  const revenue = directRevenue + franchiseRevenue
  const calcExpenses = directCalcExpenses + franchiseCost
  const grossProfit = salesData.netProfit + franchiseRevenue - franchiseCost
  const upcomingProfit = upcomingFull.revenue - upcomingFull.licenseCost - upcomingFull.gmCost

  const calcItems = useMemo(() => {
    const fixed = salesData.fixedCostBreakdown.reduce((acc, item) => acc.set(item.item, (acc.get(item.item) ?? 0) + item.amount), new Map<string, number>())
    const fcLicense = franchise ? (franchise.heldLicenseCost ?? franchise.totalLicenseCost) : 0
    const fcGm = franchise ? (franchise.heldGmCost ?? franchise.totalGmCost) : 0
    const fcOther = Math.max(0, franchiseCost - fcLicense - fcGm)
    return [
      ['ライセンス料', licenseCost + fcLicense],
      ['GM報酬', gmCost + fcGm],
      ...(salesData.totalFcCost > 0 ? [['FC料金', salesData.totalFcCost]] : []),
      ...(productionTotal > 0 ? [['制作費・調整', productionTotal]] : []),
      ...fixed,
      ...(fcOther > 0 ? [[`${franchiseLabel}のその他の費用`, fcOther]] : []),
    ] as Array<[string, number]>
  }, [salesData.fixedCostBreakdown, salesData.totalFcCost, licenseCost, gmCost, productionTotal, franchise, franchiseCost, franchiseLabel])

  // ---- 実際（月ごとに入れた入金・支出） ----
  const incomeRows = rows.filter(row => row.kind === 'income')
  const expenseRows = rows.filter(row => row.kind === 'expense')
  // Square で使われた割引。入金はすでに割引後の額なので、合計・利益には足さず見せるだけ
  const discountRows = rows.filter(row => row.kind === 'discount')
  const enteredMonths = (list: MonthlyActualExpense[]) => new Set(list.map(row => row.month))
  const missingIncome = months.filter(month => !enteredMonths(incomeRows).has(month))
  const missingExpense = months.filter(month => !enteredMonths(expenseRows).has(month))
  const actualIncome = incomeRows.reduce((sum, row) => sum + row.amount, 0)
  const incomeSplit = splitIncomeByPerformance(incomeRows)
  const actualExpense = expenseRows.reduce((sum, row) => sum + row.amount, 0)
  const incomeComplete = incomeRows.length > 0 && missingIncome.length === 0
  const expenseComplete = expenseRows.length > 0 && missingExpense.length === 0
  const showActualNumbers = actualAvailable && !isStoreFiltered
  const comparison = useMemo(() => buildExpenseComparison(calcItems, sumByCategory(expenseRows)), [calcItems, expenseRows])

  const notes: string[] = []
  if (actualAvailable && isStoreFiltered) notes.push('実際の入金・支出は組織全体の金額です。店舗で絞り込んでいるときは出しません。')
  if (showActualNumbers && incomeRows.length > 0 && missingIncome.length > 0) notes.push(`${missingIncome.map(monthLabel).join('・')}の実際の入金がまだ入っていません。`)
  if (showActualNumbers && expenseRows.length > 0 && missingExpense.length > 0) notes.push(`${missingExpense.map(monthLabel).join('・')}の実際の支出がまだ入っていません。`)
  if (showActualNumbers && rows.length > 0 && !isWholeMonths(startDate, endDate)) notes.push('期間が月の途中までです。実際の入金・支出は月全体の金額で入っています。')

  const inputButton = (kind: ActualKind) => actualAvailable ? (
    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setDialogKind(kind)}>
      <Plus className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
      {kind === 'income' ? '入金を入力' : '支出を入力'}
    </Button>
  ) : null

  return (
    <div className="space-y-3 md:space-y-4">
      {/* 利益（上段）: 主役は実際の入金 − 実際の支出。公演から計算した粗利は「見込み」として控えめに出す */}
      <div className={`grid gap-2 md:gap-3 grid-cols-1 ${showActualNumbers ? 'md:grid-cols-[2fr_1fr]' : ''}`}>
        {showActualNumbers && (
          <Card className="shadow-none border rounded-2xl">
            <CardContent className="p-4">
              <p className="text-sm font-medium">利益（実際の入金 − 実際の支出）</p>
              <p className={`mt-1 text-3xl font-bold tabular-nums ${incomeComplete && expenseComplete ? (actualIncome - actualExpense < 0 ? 'text-destructive' : 'text-green-600') : ''}`}>
                {isLoading ? '読み込み中…' : incomeComplete && expenseComplete ? signedYen(actualIncome - actualExpense) : '—'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {incomeComplete && expenseComplete
                  ? `入金 ${yen(actualIncome)} − 支出 ${yen(actualExpense)}（銀行の出金と天引き）`
                  : '実際の入金と支出が期間のすべての月に入ると出ます'}
              </p>
              {rows.length > 0 && (
                <p className="mt-0.5 text-xs text-muted-foreground">{actualsFreshnessText(rows, formatJstDateTime)}</p>
              )}
            </CardContent>
          </Card>
        )}
        <Card className="shadow-none border border-dashed rounded-2xl bg-muted/30">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">見込みの粗利（公演から計算・実際の数字ではありません）</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-muted-foreground" {...devDb('calc:net_profit')}>{signedYen(grossProfit)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              計算上の売上 {yen(revenue)} − 計算上の支出 {yen(calcExpenses)}。満席か貸切の開催済み公演だけ。固定費は月額の満額。
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 2列: 左に収入、右に支出（狭い画面では縦に並べる） */}
      <div className="grid gap-3 md:gap-4 grid-cols-1 lg:grid-cols-2 items-start">
        <ColumnCard title="収入" total={showActualNumbers && incomeComplete ? yen(actualIncome) : yen(revenue)}>
          {showActualNumbers && (
            <div className="space-y-1">
              <SubHeading action={inputButton('income')}>実際の入金</SubHeading>
              {incomeRows.length === 0 ? (
                <p className="text-xs text-muted-foreground">まだ入力されていません（Squareの売上やBOOTHなどの入金を月ごとに入れます）</p>
              ) : (
                <div className="text-sm divide-y divide-border/50">
                  {sumByCategory(incomeSplit.performance).map(([category, amount]) => <Row key={category} label={category} value={yen(amount)} />)}
                  {incomeSplit.other.length > 0 && (
                    <>
                      <p className="pt-2 pb-0.5 text-xs text-muted-foreground">公演以外の入金</p>
                      {sumByCategory(incomeSplit.other).map(([category, amount]) => <Row key={category} label={category} value={yen(amount)} />)}
                    </>
                  )}
                  <Row label="実際の入金の合計（これが収入）" value={yen(actualIncome)} strong />
                </div>
              )}
              {discountRows.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs text-muted-foreground">使われた割引（入金からすでに引かれています。利益は変わりません）</p>
                  <div className="text-sm divide-y divide-border/50">
                    {sumByCategory(discountRows).map(([category, amount]) => <Row key={category} label={category} value={yen(amount)} muted />)}
                    <Row label="割引の合計（参考・合計や利益には入れない）" value={yen(discountRows.reduce((total, row) => total + row.amount, 0))} muted />
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="space-y-1">
            <SubHeading>{showActualNumbers ? '参考：計算上の売上（公演から・開催済みの満席か貸切）' : '計算上の売上（公演から・開催済みの満席か貸切）'}</SubHeading>
            <div className="text-sm divide-y divide-border/50">
              <Row label={`公演 ${heldEvents}件${heldEvents > 0 ? `（平均 ${yen((revenue - adjustmentIncome) / heldEvents)}）` : ''}`} value={yen(directRevenue - adjustmentIncome)} />
              {franchise && <Row label={`${franchiseLabel}の公演 ${franchiseEvents}件`} value={yen(franchiseRevenue)} />}
              {adjustmentIncome > 0 && <Row label="調整の収入" value={yen(adjustmentIncome)} />}
              {/* 「合計」が2つ並ぶと紛らわしい（えいきち 12/30「合計ってどっちが合計」）。計算上は参考の数字として出す */}
              {(adjustmentIncome > 0 || !showActualNumbers || franchise) && <Row label={showActualNumbers ? '計算上の売上（参考）' : '合計'} value={yen(revenue)} strong={!showActualNumbers} muted={showActualNumbers} />}
              {/* 計算上の売上は公演だけなので、差は「公演以外の入金」と「公演の入金どうしの差」に分けて出す */}
              {showActualNumbers && incomeComplete && <Row label="実際の入金との差" value={signedYen(actualIncome - revenue)} muted />}
              {showActualNumbers && incomeComplete && incomeSplit.otherTotal !== 0 && (
                <>
                  <Row label="　うち公演以外の入金（BOOTH・他店のライセンス料など）" value={signedYen(incomeSplit.otherTotal)} muted />
                  <Row label="　うち公演の入金（Square）と計算上の差" value={signedYen(incomeSplit.performanceTotal - revenue)} muted />
                </>
              )}
            </div>
          </div>
        </ColumnCard>

        <ColumnCard title="支出" total={showActualNumbers && expenseComplete ? yen(actualExpense) : yen(calcExpenses)}>
          <div className="space-y-1">
            <SubHeading action={inputButton('expense')}>
              {showActualNumbers ? '項目ごと（実際は銀行の出金と天引き、計算上は公演から）' : '計算上の支出（公演から・開催済み）'}
            </SubHeading>
            {(() => {
              // 固定費と変動費の合計を表の上に並べる（えいきち 12/31「固定費と変動費でわかりやすくして」）
              const rows = showActualNumbers ? comparison : calcItems.map(([category, amount]) => ({ category, calc: amount, actual: null as number | null }))
              const totals = EXPENSE_SECTIONS.map(section => {
                const list = rows.filter(row => expenseGroupOf(row.category).section === section.key)
                return {
                  key: section.key,
                  name: section.key === 'main' ? '固定費' : '変動費',
                  actual: list.reduce((total, row) => total + (row.actual ?? 0), 0),
                  calc: list.reduce((total, row) => total + (row.calc ?? 0), 0),
                }
              })
              return (
                <div className="grid grid-cols-2 gap-2 pb-1">
                  {totals.map(item => (
                    <div key={item.key} className="rounded-md border bg-muted/40 px-3 py-2">
                      <div className="text-xs text-muted-foreground">{item.name}</div>
                      <div className="text-base font-semibold tabular-nums">{yen(showActualNumbers ? item.actual : item.calc)}</div>
                      {showActualNumbers && <div className="text-xs text-muted-foreground tabular-nums">計算上 {yen(item.calc)}</div>}
                    </div>
                  ))}
                </div>
              )
            })()}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground border-b">
                    <th className="text-left font-normal py-1">項目</th>
                    {showActualNumbers && <th className="text-right font-normal py-1 pl-2">実際</th>}
                    <th className="text-right font-normal py-1 pl-2">計算上</th>
                    {showActualNumbers && <th className="text-right font-normal py-1 pl-2">差</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {(() => {
                    const tableRows = showActualNumbers ? comparison : orderByExpenseGroup(calcItems.map(([category, amount]) => ({ category, calc: amount, actual: null as number | null })))
                    const cols = showActualNumbers ? 4 : 2
                    const sum = (list: typeof tableRows, key: 'actual' | 'calc') => list.reduce((total, row) => total + (row[key] ?? 0), 0)
                    return EXPENSE_SECTIONS.map(section => {
                      const sectionRows = tableRows.filter(row => expenseGroupOf(row.category).section === section.key)
                      if (sectionRows.length === 0) return null
                      const sectionActual = sum(sectionRows, 'actual')
                      const sectionCalc = sum(sectionRows, 'calc')
                      return (
                        <React.Fragment key={section.key}>
                          <tr className="border-t">
                            <td colSpan={cols} className="pt-3 pb-0.5 text-sm font-semibold">{section.label}</td>
                          </tr>
                    {EXPENSE_GROUPS.filter(group => group.section === section.key).map(group => {
                      const groupRows = tableRows.filter(row => expenseGroupOf(row.category).key === group.key)
                      if (groupRows.length === 0) return null
                      const productionRows = groupRows.filter(row => isProductionCategory(row.category))
                      const sumActual = productionRows.reduce((sum, row) => sum + (row.actual ?? 0), 0)
                      const sumCalc = productionRows.reduce((sum, row) => sum + (row.calc ?? 0), 0)
                      const lastProduction = productionRows[productionRows.length - 1]
                      return (
                        <React.Fragment key={group.key}>
                          <tr>
                            <td colSpan={cols} className={`pt-3 pb-1 text-xs ${group.key === 'production' ? 'font-semibold text-orange-700 dark:text-orange-300' : 'text-muted-foreground'}`}>
                              <span className={`inline-block h-2 w-2 rounded-full mr-1.5 align-middle ${group.dotClass}`} aria-hidden="true" />
                              {group.label}
                            </td>
                          </tr>
                          {groupRows.map(row => {
                            const production = isProductionCategory(row.category)
                            return (
                              <React.Fragment key={row.category}>
                                <tr className={`${production ? PRODUCTION_ROW_CLASS : ''} ${row.calc === 0 && !row.actual ? 'text-muted-foreground text-xs' : ''}`}>
                                  <td className={`py-1 pr-2 pl-3.5 ${production ? 'font-medium text-orange-700 dark:text-orange-300' : ''}`}>{row.category}</td>
                                  {showActualNumbers && <td className="py-1 pl-2 text-right tabular-nums whitespace-nowrap">{row.actual != null ? yen(row.actual) : '—'}</td>}
                                  <td className="py-1 pl-2 text-right tabular-nums whitespace-nowrap text-muted-foreground">{row.calc != null ? yen(row.calc) : '—'}</td>
                                  {showActualNumbers && (
                                    <td className="py-1 pl-2 text-right tabular-nums whitespace-nowrap text-muted-foreground">
                                      {row.calc != null && row.actual != null ? signedYen(row.actual - row.calc) : ''}
                                    </td>
                                  )}
                                </tr>
                                {row === lastProduction && (
                                  <tr className={`${PRODUCTION_ROW_CLASS} font-semibold text-orange-700 dark:text-orange-300`}>
                                    <td className="py-1 pr-2 pl-3.5">制作費の合計</td>
                                    {showActualNumbers && <td className="py-1 pl-2 text-right tabular-nums whitespace-nowrap">{yen(sumActual)}</td>}
                                    <td className="py-1 pl-2 text-right tabular-nums whitespace-nowrap">{yen(sumCalc)}</td>
                                    {showActualNumbers && <td className="py-1 pl-2 text-right tabular-nums whitespace-nowrap">{signedYen(sumActual - sumCalc)}</td>}
                                  </tr>
                                )}
                              </React.Fragment>
                            )
                          })}
                          {group.key === 'license' && showActualNumbers && (() => {
                            // ライセンス料の実際と計算上の差の内訳（えいきち 12/30「なんでMMQ計算とずれるのか」「それを書かないとだめ」「この金額分」）
                            const calcLicense = calcItems.find(([category]) => category === 'ライセンス料')?.[1] ?? 0
                            const licenseRows = sumByCategory(expenseRows.filter(row => row.category.startsWith('ライセンス料')))
                            const actualLicense = licenseRows.reduce((total, [, amount]) => total + amount, 0)
                            const otherRows = licenseRows.filter(([category]) => category !== 'ライセンス料')
                            const diff = actualLicense - calcLicense
                            const shift = prevMonthLicenseCost != null ? prevMonthLicenseCost - calcLicense : null
                            const rest = diff - otherRows.reduce((total, [, amount]) => total + amount, 0) - (shift ?? 0)
                            return (
                              <tr>
                                <td colSpan={cols} className="pb-2 pl-3.5 pr-2 text-xs text-muted-foreground leading-relaxed">
                                  {licenseRows.length > 0 && expenseComplete && (
                                    <div className="mb-1 space-y-0.5">
                                      <div className="flex justify-between gap-2"><span>ライセンス料の実際と計算上の差</span><span className="tabular-nums">{signedYen(diff)}</span></div>
                                      {otherRows.map(([category, amount]) => (
                                        <div key={category} className="flex justify-between gap-2 pl-3"><span>{category.replace(/^ライセンス料/, '')}</span><span className="tabular-nums">{signedYen(amount)}</span></div>
                                      ))}
                                      {shift != null && (
                                        <div className="flex justify-between gap-2 pl-3"><span>支払いの月のずれ（前の月の公演の分 {yen(prevMonthLicenseCost!)} − この月の公演の分 {yen(calcLicense)}）</span><span className="tabular-nums">{signedYen(shift)}</span></div>
                                      )}
                                      <div className="flex justify-between gap-2 pl-3"><span>残り（理由は未確認）</span><span className="tabular-nums">{signedYen(rest)}</span></div>
                                    </div>
                                  )}
                                  ずれる理由：実際は公演の翌月に払うので、この月の実際はおもに前の月の公演の分です。実際の支払いには他店の分・BOOTHやグッズの分なども入り、「ライセンス料（他店の分）」などに分けた行は変動費に出ます。計算上には大宮店の公演の分も入っています。
                                </td>
                              </tr>
                            )
                          })()}
                        </React.Fragment>
                      )
                    })}
                          <tr className="font-semibold">
                            <td className="py-1 pr-2 pl-3.5">{section.key === 'main' ? '固定費の合計' : '変動費の合計'}</td>
                            {showActualNumbers && <td className="py-1 pl-2 text-right tabular-nums whitespace-nowrap">{yen(sectionActual)}</td>}
                            <td className="py-1 pl-2 text-right tabular-nums whitespace-nowrap text-muted-foreground">{yen(sectionCalc)}</td>
                            {showActualNumbers && <td className="py-1 pl-2 text-right tabular-nums whitespace-nowrap text-muted-foreground">{signedYen(sectionActual - sectionCalc)}</td>}
                          </tr>
                        </React.Fragment>
                      )
                    })
                  })()}
                  <tr className="font-semibold border-t-2">
                    <td className="py-1.5">合計</td>
                    {showActualNumbers && <td className="py-1.5 pl-2 text-right tabular-nums whitespace-nowrap">{expenseRows.length > 0 ? yen(actualExpense) : '未入力'}</td>}
                    <td className="py-1.5 pl-2 text-right tabular-nums whitespace-nowrap text-muted-foreground">{yen(calcExpenses)}</td>
                    {showActualNumbers && <td className="py-1.5 pl-2 text-right tabular-nums whitespace-nowrap">{expenseComplete ? signedYen(actualExpense - calcExpenses) : ''}</td>}
                  </tr>
                </tbody>
              </table>
            </div>
            {showActualNumbers && <p className="text-xs text-muted-foreground">項目名が同じものだけ横に並べています。分け方が違う項目は片方だけに出ます。</p>}
          </div>

          {/* 制作費・調整（入力の入口） */}
          <div className="space-y-1">
            <SubHeading action={onProductionCostClick ? (
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onProductionCostClick}>
                <Plus className="h-3.5 w-3.5 mr-1" aria-hidden="true" />制作費・調整を追加
              </Button>
            ) : null}>制作費・調整（計算上の支出に含む）</SubHeading>
            {salesData.productionCostBreakdown.length + salesData.propsCostBreakdown.length + (salesData.adjustmentEntries?.length ?? 0) === 0 ? (
              <p className="text-xs text-muted-foreground">この期間はありません</p>
            ) : (
              <div className="text-xs divide-y divide-border/50">
                {salesData.productionCostBreakdown.map((item, index) => {
                  const editable = Boolean(item.isEditable && item.id && item.date && onProductionCostEdit)
                  return (
                    <button key={`prod-${index}`} type="button" disabled={!editable}
                      className={`w-full flex justify-between gap-2 py-1 text-left ${editable ? 'hover:bg-muted rounded-md px-1 -mx-1' : 'cursor-default'}`}
                      onClick={() => editable && onProductionCostEdit!({ id: item.id!, date: item.date!, category: item.item, amount: item.amount, store_id: item.store_id, scenario_id: item.scenario_id })}>
                      <span className="truncate">{item.scenario} / {item.item}</span>
                      <span className="whitespace-nowrap tabular-nums">{yen(item.amount)}</span>
                    </button>
                  )
                })}
                {salesData.propsCostBreakdown.map((item, index) => (
                  <Row key={`prop-${index}`} label={`${item.scenario} / ${item.item}`} value={yen(item.amount)} />
                ))}
                {(salesData.adjustmentEntries ?? []).map(entry => (
                  <button key={`adj-${entry.id}`} type="button" disabled={!onAdjustmentEdit}
                    className={`w-full flex justify-between gap-2 py-1 text-left ${onAdjustmentEdit ? 'hover:bg-muted rounded-md px-1 -mx-1' : 'cursor-default'}`}
                    onClick={() => onAdjustmentEdit?.(entry)}>
                    <span className="truncate">{formatJstYmd(entry.date)} {entry.description || entry.category}</span>
                    <span className={`whitespace-nowrap tabular-nums ${entry.type === 'income' ? 'text-green-600' : ''}`}>
                      {entry.type === 'income' ? `+${yen(entry.amount)}（収入）` : yen(entry.amount)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </ColumnCard>
      </div>

      {notes.length > 0 && (
        <div className="space-y-0.5 text-muted-foreground">
          {notes.map(note => <p key={note} className="text-xs">{note}</p>)}
        </div>
      )}

      {/* 見込み（今日以降。粗利にも実績にも入れない） */}
      {(upcomingFull.count > 0 || upcomingNotFull.count > 0) && (
        <Card className="shadow-none border border-dashed rounded-2xl">
          <CardContent className="p-4 space-y-1 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-semibold">今日以降の見込み（粗利・実績には入れていません）</p>
              <span className="font-bold tabular-nums">{signedYen(upcomingProfit)}</span>
            </div>
            {upcomingFull.count > 0 && (
              <p className="text-xs">
                満席か貸切の {upcomingFull.count}公演：売上 {yen(upcomingFull.revenue)} − ライセンス料 {yen(upcomingFull.licenseCost)} − GM報酬 {yen(upcomingFull.gmCost)}。
                
              </p>
            )}
            {upcomingNotFull.count > 0 && (
              <p className="text-xs text-muted-foreground">
                満席でも貸切でもない {upcomingNotFull.count}公演（予約済み {yen(upcomingNotFull.revenue)}）は見込みにも入れていません。
              </p>
            )}
          </CardContent>
        </Card>
      )}
      {heldNotFull.count > 0 && (
        <p className="text-xs text-muted-foreground">
          開催済みで満席でも貸切でもない {heldNotFull.count}公演の予約の金額 {yen(heldNotFull.revenue)} は売上に入れていません（その公演のライセンス料・GM報酬は実際に払うので支出に入れています）。
        </p>
      )}

      {actualAvailable && (
        <ActualExpensesDialog
          open={dialogKind !== null}
          onOpenChange={open => { if (!open) setDialogKind(null) }}
          kind={dialogKind ?? 'expense'}
          months={months}
          rows={rows.filter(row => row.kind === (dialogKind ?? 'expense'))}
          dateRange={dateRange}
        />
      )}
    </div>
  )
}
