import type { MonthlyActualExpense } from '@/lib/api/monthlyActualExpensesApi'

export interface MonthlyBalance {
  income: [string, number][]
  expense: [string, number][]
  incomeTotal: number
  expenseTotal: number
  net: number
  hasIncome: boolean
  hasExpense: boolean
}

const byCategory = (rows: MonthlyActualExpense[]): [string, number][] =>
  [...rows.reduce((map, row) => map.set(row.category, (map.get(row.category) ?? 0) + Number(row.amount)), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'))

/** その月（YYYY-MM-01）の行だけを、収入・支出それぞれ項目ごとに合計して金額の大きい順に並べる */
export function buildMonthlyBalance(rows: MonthlyActualExpense[], month: string): MonthlyBalance {
  const inMonth = rows.filter(row => row.month.slice(0, 7) === month.slice(0, 7))
  const income = byCategory(inMonth.filter(row => row.kind === 'income'))
  const expense = byCategory(inMonth.filter(row => row.kind === 'expense'))
  const incomeTotal = income.reduce((sum, [, amount]) => sum + amount, 0)
  const expenseTotal = expense.reduce((sum, [, amount]) => sum + amount, 0)
  return {
    income,
    expense,
    incomeTotal,
    expenseTotal,
    net: incomeTotal - expenseTotal,
    hasIncome: income.length > 0,
    hasExpense: expense.length > 0,
  }
}

/** YYYY-MM-01 を n か月ずらす */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const index = y * 12 + (m - 1) + n
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`
}
