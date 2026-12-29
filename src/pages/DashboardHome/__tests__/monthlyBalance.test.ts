import { describe, expect, it } from 'vitest'
import { buildMonthlyBalance, shiftMonth } from '../monthlyBalance'
import type { MonthlyActualExpense } from '@/lib/api/monthlyActualExpensesApi'

const row = (month: string, kind: 'income' | 'expense', category: string, amount: number): MonthlyActualExpense =>
  ({ month, kind, category, amount, note: null })

describe('buildMonthlyBalance', () => {
  it('その月の収入・支出を項目ごとに合計し、金額の大きい順に並べる', () => {
    const balance = buildMonthlyBalance([
      row('2026-12-01', 'income', '大塚', 100),
      row('2026-12-01', 'income', 'フォレスト', 300),
      row('2026-12-01', 'expense', '家賃', 50),
      row('2026-12-01', 'expense', '給与', 200),
      row('2026-12-01', 'expense', '家賃', 30),
      row('2026-11-01', 'income', 'フォレスト', 999),
    ], '2026-12-01')
    expect(balance.income).toEqual([['フォレスト', 300], ['大塚', 100]])
    expect(balance.expense).toEqual([['給与', 200], ['家賃', 80]])
    expect(balance.incomeTotal).toBe(400)
    expect(balance.expenseTotal).toBe(280)
    expect(balance.net).toBe(120)
  })

  it('入力が無い月は未入力として扱う', () => {
    const balance = buildMonthlyBalance([row('2026-12-01', 'expense', '家賃', 10)], '2027-01-01')
    expect(balance.hasIncome).toBe(false)
    expect(balance.hasExpense).toBe(false)
  })
})

describe('shiftMonth', () => {
  it('年をまたいで月をずらす', () => {
    expect(shiftMonth('2027-01-01', -1)).toBe('2026-12-01')
    expect(shiftMonth('2026-12-01', 1)).toBe('2027-01-01')
  })
})
