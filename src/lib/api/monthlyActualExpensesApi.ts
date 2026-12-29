/**
 * 売上ページ「実際の入金・出金」（月ごとの実績、項目別）の読み書き。
 * 表への直接権限は無く、RPC（組織の管理者のみ）を通す。migration 20261229090000・20261229130000・20261230090000。
 * Square から自動で入る行（source=square）は手入力の保存で消えず、同じ項目名の手入力は入らない。
 */
import { supabase } from '@/lib/supabase'

/** expense = 出金（銀行から出たお金）、income = 入金・売上（スクエアの決済など） */
export type ActualKind = 'expense' | 'income'

export interface MonthlyActualExpense {
  month: string // YYYY-MM-01
  /** discount は Square で使われた割引（入金からすでに引かれた額。合計・利益には足さない） */
  kind: ActualKind | 'discount'
  category: string
  amount: number
  note: string | null
  updated_at?: string
  /** manual = 手入力、square = Square から自動（1時間ごと、20261230090000） */
  source?: 'manual' | 'square'
  synced_at?: string | null
}

export interface MonthlyActualExpenseInput {
  category: string
  amount: number
  note?: string | null
}

export { actualsFreshnessText, isSquareRow, latestSquareSync } from './monthlyActualFreshness'

export const monthlyActualExpensesApi = {
  /** 期間に重なる月の実績（月の古い順・金額の大きい順） */
  async list(startDate: string, endDate: string): Promise<MonthlyActualExpense[]> {
    const { data, error } = await supabase.rpc('list_monthly_actual_expenses', { p_from: startDate, p_to: endDate })
    if (error) throw error
    return ((data ?? []) as MonthlyActualExpense[]).map(row => ({ ...row, kind: row.kind === 'income' || row.kind === 'discount' ? row.kind : 'expense' }))
  },

  /** 1か月・1種類分の手入力の行をまとめて置き換える（空配列でその月のその種類の手入力を消す）。Square と同じ項目名は入らず、その件数を返す */
  async saveMonth(month: string, items: MonthlyActualExpenseInput[], kind: ActualKind = 'expense'): Promise<{ skippedSquare: number }> {
    const { data, error } = await supabase.rpc('save_monthly_actual_expenses', { p_month: month, p_items: items, p_kind: kind })
    if (error) throw error
    const result = data as { success?: boolean; skipped_square?: number } | null
    if (!result || result.success !== true) throw new Error('保存できませんでした')
    return { skippedSquare: Number(result.skipped_square ?? 0) }
  },
}
