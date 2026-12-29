/**
 * 売上ページ「実際の入金・出金」（月ごとの実績、項目別）の読み書き。
 * 表への直接権限は無く、RPC（組織の管理者のみ）を通す。migration 20261229090000・20261229130000。
 */
import { supabase } from '@/lib/supabase'

/** expense = 出金（銀行から出たお金）、income = 入金・売上（スクエアの決済など） */
export type ActualKind = 'expense' | 'income'

export interface MonthlyActualExpense {
  month: string // YYYY-MM-01
  kind: ActualKind
  category: string
  amount: number
  note: string | null
  updated_at?: string
}

export interface MonthlyActualExpenseInput {
  category: string
  amount: number
  note?: string | null
}

export const monthlyActualExpensesApi = {
  /** 期間に重なる月の実績（月の古い順・金額の大きい順） */
  async list(startDate: string, endDate: string): Promise<MonthlyActualExpense[]> {
    const { data, error } = await supabase.rpc('list_monthly_actual_expenses', { p_from: startDate, p_to: endDate })
    if (error) throw error
    return ((data ?? []) as MonthlyActualExpense[]).map(row => ({ ...row, kind: row.kind === 'income' ? 'income' : 'expense' }))
  },

  /** 1か月・1種類分をまとめて置き換える（空配列でその月のその種類を消す） */
  async saveMonth(month: string, items: MonthlyActualExpenseInput[], kind: ActualKind = 'expense'): Promise<void> {
    const { data, error } = await supabase.rpc('save_monthly_actual_expenses', { p_month: month, p_items: items, p_kind: kind })
    if (error) throw error
    if (!data || (data as { success?: boolean }).success !== true) throw new Error('保存できませんでした')
  },
}
