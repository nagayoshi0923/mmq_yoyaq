/**
 * 実際の出金（銀行の実績）まわりの純粋関数。
 */

/** 期間（YYYY-MM-DD）に重なる月の初日（YYYY-MM-01）を古い順に返す */
export function monthsInRange(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return []
  const [sy, sm] = startDate.split('-').map(Number)
  const [ey, em] = endDate.split('-').map(Number)
  const months: string[] = []
  let y = sy
  let m = sm
  while (y < ey || (y === ey && m <= em)) {
    months.push(`${y}-${String(m).padStart(2, '0')}-01`)
    m++
    if (m > 12) { m = 1; y++ }
    if (months.length > 240) break
  }
  return months
}

/** 期間が月の初日から月末までをそのまま覆っているか（実績と見込みを比べられるか） */
export function isWholeMonths(startDate: string, endDate: string): boolean {
  if (!startDate || !endDate) return false
  if (!startDate.endsWith('-01')) return false
  const [y, m, d] = endDate.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return d === lastDay
}

export interface ParsedExpenseLine {
  category: string
  amount: number
  note: string | null
}

/**
 * 貼り付けた表（1行1項目。「項目 金額 メモ」をタブ・カンマ・空白で区切る）を読む。
 * 金額の「円」「¥」「,」は外す。読めない行は errors に行番号つきで返す。
 * 同じ項目が複数行あれば合計する。
 */
export function parseExpenseLines(text: string): { items: ParsedExpenseLine[]; errors: string[] } {
  const byCategory = new Map<string, ParsedExpenseLine>()
  const errors: string[] = []
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim()
    if (!line) return
    let category: string
    let amountText: string
    let note: string | null
    if (line.includes('\t')) {
      const cells = line.split('\t').map(cell => cell.trim())
      ;[category, amountText] = [cells[0] ?? '', cells[1] ?? '']
      note = cells.slice(2).filter(Boolean).join(' ') || null
    } else {
      // 区切りはカンマ・空白。金額の中の「,」は桁区切りとして残す
      const match = line.match(/^(.+?)[\s,，]+([¥￥]?[\d,，]+円?)(?:[\s,，]+(.*))?$/)
      category = match?.[1]?.trim() ?? line
      amountText = match?.[2] ?? ''
      note = match?.[3]?.trim() || null
    }
    if (/^(項目|科目|category)$/i.test(category)) return
    const amount = Number(amountText.replace(/[¥￥,，円]/g, ''))
    if (!category || !/^[¥￥]?[\d,，]+円?$/.test(amountText) || !Number.isInteger(amount)) {
      errors.push(`${index + 1}行目「${line.slice(0, 30)}」: 項目と金額（0以上の整数）が読めません`)
      return
    }
    category = category.slice(0, 60)
    note = note ? note.slice(0, 500) : null
    const current = byCategory.get(category)
    if (current) {
      current.amount += amount
      current.note = [current.note, note].filter(Boolean).join(' / ') || null
    } else {
      byCategory.set(category, { category, amount, note })
    }
  })
  return { items: [...byCategory.values()], errors }
}
