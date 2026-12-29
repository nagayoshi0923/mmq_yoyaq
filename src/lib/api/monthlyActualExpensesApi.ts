/**
 * 売上ページ「実際の出金」（月ごとの銀行の実績、項目別）の読み書き。
 * 表への直接権限は無く、RPC（組織の管理者のみ）を通す。migration 20261229090000。
 */
import { supabase } from '@/lib/supabase'

export interface MonthlyActualExpense {
  month: string // YYYY-MM-01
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
    return (data ?? []) as MonthlyActualExpense[]
  },

  /** 1か月分をまとめて置き換える（空配列でその月を消す） */
  async saveMonth(month: string, items: MonthlyActualExpenseInput[]): Promise<void> {
    const { data, error } = await supabase.rpc('save_monthly_actual_expenses', { p_month: month, p_items: items })
    if (error) throw error
    if (!data || (data as { success?: boolean }).success !== true) throw new Error('保存できませんでした')
  },
}
