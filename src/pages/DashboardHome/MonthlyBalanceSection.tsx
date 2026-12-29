import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { StatCard, StatGrid } from '@/components/patterns/stat/StatCard'
import { actualsFreshnessText, monthlyActualExpensesApi, type MonthlyActualExpense } from '@/lib/api/monthlyActualExpensesApi'
import { formatJstDateTime } from '@/utils/jstDate'
import { logger } from '@/utils/logger'
import { buildMonthlyBalance, shiftMonth } from './monthlyBalance'

const yen = (amount: number) => `¥${Math.round(amount).toLocaleString('ja-JP')}`
const signedYen = (amount: number) => `${amount < 0 ? '−' : ''}${yen(Math.abs(amount))}`
const monthLabel = (month: string) => `${Number(month.slice(0, 4))}年${Number(month.slice(5, 7))}月`

/** 今日の月（日本時間）の1日 YYYY-MM-01 */
const currentMonthJst = () => {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit' }).format(new Date())
  return `${ymd.slice(0, 7)}-01`
}

const lastDayOf = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return `${month.slice(0, 7)}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}

const ItemList: React.FC<{ title: string; items: [string, number][]; total: number }> = ({ title, items, total }) => (
  <Card className="rounded-2xl">
    <CardContent className="p-4">
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-sm font-semibold">{yen(total)}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">まだ入力されていません（売上ページの「見込みと実績」から入力できます）</p>
      ) : (
        <ul className="divide-y divide-border/60 text-sm">
          {items.map(([category, amount]) => (
            <li key={category} className="flex justify-between gap-2 py-1.5">
              <span className="truncate">{category}</span>
              <span className="whitespace-nowrap tabular-nums">{yen(amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </CardContent>
  </Card>
)

/**
 * 管理画面トップ「今月の収支」: 売上ページで入れた実際の入金・出金を、項目ごとに金額の大きい順で出す。
 * 会社のお金の情報なので組織の管理者だけ（RPC も管理者以外は断る）。項目名は入力されたものをそのまま出す。
 */
export function MonthlyBalanceSection() {
  const [month, setMonth] = useState(currentMonthJst)
  const thisMonth = currentMonthJst()

  const { data: rows = [], isLoading, error } = useQuery<MonthlyActualExpense[]>({
    queryKey: ['monthly-actual-expenses', month, lastDayOf(month)],
    queryFn: () => monthlyActualExpensesApi.list(month, lastDayOf(month)),
    retry: false,
    staleTime: 60 * 1000,
  })

  const balance = useMemo(() => buildMonthlyBalance(rows, month), [rows, month])

  if (error) {
    logger.warn('今月の収支を読めません', error)
    return null
  }

  return (
    <section>
      <div className="flex items-center justify-between mb-4 gap-2">
        <div>
          <h2 className="text-base font-semibold">{monthLabel(month)}の収支</h2>
          {rows.length > 0 && <p className="text-xs text-muted-foreground">{actualsFreshnessText(rows, formatJstDateTime)}</p>}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" aria-label="前の月" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" disabled={month === thisMonth} onClick={() => setMonth(thisMonth)}>
            今月
          </Button>
          <Button variant="outline" size="sm" aria-label="次の月" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">読み込み中…</p>
      ) : (
        <div className="space-y-4">
          <StatGrid className="sm:grid-cols-3">
            <StatCard label="収入（実際の入金）" value={balance.hasIncome ? yen(balance.incomeTotal) : '未入力'} />
            <StatCard label="支出（実際の出金・天引き）" value={balance.hasExpense ? yen(balance.expenseTotal) : '未入力'} />
            <StatCard
              label="差し引き"
              value={balance.hasIncome && balance.hasExpense ? signedYen(balance.net) : '—'}
              tone={balance.hasIncome && balance.hasExpense ? (balance.net < 0 ? 'destructive' : 'success') : 'default'}
              sub={balance.hasIncome && balance.hasExpense ? undefined : '収入と支出の両方が入ると出ます'}
            />
          </StatGrid>
          <div className="grid gap-4 md:grid-cols-2">
            <ItemList title="収入の内訳" items={balance.income} total={balance.incomeTotal} />
            <ItemList title="支出の内訳" items={balance.expense} total={balance.expenseTotal} />
          </div>
        </div>
      )}
    </section>
  )
}
