// 実際の入出金の「出どころ」と「いつ時点の数字か」（supabase に依存しない部分）。
import type { MonthlyActualExpense } from './monthlyActualExpensesApi'

export const isSquareRow = (row: Pick<MonthlyActualExpense, 'source'>): boolean => row.source === 'square'

/** Square から最後に取り込んだ時刻（その行の中でいちばん新しいもの）。無ければ null。 */
export function latestSquareSync(rows: MonthlyActualExpense[]): string | null {
  let latest: string | null = null
  for (const row of rows) {
    if (!isSquareRow(row) || !row.synced_at) continue
    if (!latest || row.synced_at > latest) latest = row.synced_at
  }
  return latest
}


/** 「いつ時点の数字か」: 「Square 2026/12/30 05:07 時点・手入力 2026/12/29 16:20 更新」。行が無ければ空文字。 */
export function actualsFreshnessText(rows: MonthlyActualExpense[], formatDateTime: (value: string) => string): string {
  const parts: string[] = []
  const square = latestSquareSync(rows)
  if (square) parts.push(`Square ${formatDateTime(square)} 時点`)
  let manual: string | null = null
  for (const row of rows) {
    if (isSquareRow(row) || !row.updated_at) continue
    if (!manual || row.updated_at > manual) manual = row.updated_at
  }
  if (manual) parts.push(`手入力 ${formatDateTime(manual)} 更新`)
  return parts.join('・')
}
