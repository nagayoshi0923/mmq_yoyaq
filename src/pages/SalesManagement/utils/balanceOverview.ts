import type { MonthlyActualExpense } from '@/lib/api/monthlyActualExpensesApi'

export interface ExpenseComparisonRow {
  category: string
  /** 公演から計算した金額（無い項目は null） */
  calc: number | null
  /** 実際に入れた金額（無い項目は null） */
  actual: number | null
}

/** 項目ごとに合計して、金額の大きい順に並べる */
export const sumByCategory = (rows: Pick<MonthlyActualExpense, 'category' | 'amount'>[]): Array<[string, number]> =>
  [...rows.reduce((map, row) => map.set(row.category, (map.get(row.category) ?? 0) + Number(row.amount)), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'))

/**
 * 計算上の項目名を、実際の支出の項目名にそろえる（えいきち 12/30「差額が何で起きてるかみたい」「給与とGM報酬をわけて」）。
 * GM報酬と社員1〜3（給与）は分けたまま、実際の側も同じ名前で入る。光熱費・電気代は「水道光熱費」にまとめる。
 */
const CALC_TO_ACTUAL_CATEGORY: Record<string, string> = {
  光熱費: '水道光熱費',
  電気代: '水道光熱費',
}

/** Square の売上から天引きされる項目（名前が変わる前の「返済額」も含む） */
export const isSquareCategory = (category: string) => /Square|スクエア/.test(category) || category === '返済額'

/** Square の項目を後ろにまとめる（えいきち 12/30「スクエア項目はわかりやすいように並べて」）。ほかの並びは変えない */
export const squareLast = <T extends { category: string }>(rows: T[]): T[] =>
  [...rows.filter(row => !isSquareCategory(row.category)), ...rows.filter(row => isSquareCategory(row.category))]

/** Square の項目を先にまとめる（入金の店別など） */
/**
 * 実際の入金を「公演の入金（Square の店ごとの受取）」と「公演以外の入金（BOOTH・他店のライセンス料など）」に分ける。
 * 計算上の売上は公演からしか出ないので、「実際の入金との差」は公演の入金どうしで比べる（2026-12-30 窓口・バックオフィス）。
 */
export const splitIncomeByPerformance = (rows: Pick<MonthlyActualExpense, 'category' | 'amount'>[]) => {
  const performance = rows.filter(row => isSquareCategory(row.category))
  const other = rows.filter(row => !isSquareCategory(row.category))
  const total = (list: typeof rows) => list.reduce((sum, row) => sum + row.amount, 0)
  return { performance, other, performanceTotal: total(performance), otherTotal: total(other) }
}

export const squareFirst = <T,>(rows: Array<[string, T]>): Array<[string, T]> =>
  [...rows.filter(([category]) => isSquareCategory(category)), ...rows.filter(([category]) => !isSquareCategory(category))]

/**
 * 支出の表のまとまり（えいきち 12/30「制作費って大事な項目だからちゃんと分けて」「色を入れて」）。
 * 色は仕分け表と同じ: 制作費=オレンジ、ライセンス=紫、人件費=青、家賃・光熱費=緑。
 * 知らない名前は「その他」に入る（表から消えない・合計から漏れない）。
 */
export interface ExpenseGroup {
  key: 'production' | 'license' | 'people' | 'place' | 'other' | 'square'
  label: string
  dotClass: string
  rowClass: string
}
export const EXPENSE_GROUPS: ExpenseGroup[] = [
  { key: 'production', label: '制作費', dotClass: 'bg-orange-500', rowClass: 'bg-orange-50 dark:bg-orange-950/30' },
  { key: 'license', label: 'ライセンス', dotClass: 'bg-purple-500', rowClass: '' },
  { key: 'people', label: '人件費', dotClass: 'bg-blue-500', rowClass: '' },
  { key: 'place', label: '家賃・光熱費', dotClass: 'bg-green-600', rowClass: '' },
  { key: 'other', label: 'その他', dotClass: 'bg-muted-foreground/40', rowClass: '' },
  { key: 'square', label: 'Square（売上から天引き・銀行の出金ではない）', dotClass: 'bg-muted-foreground', rowClass: '' },
]

export function expenseGroupOf(category: string): ExpenseGroup {
  const key: ExpenseGroup['key'] = isSquareCategory(category) ? 'square'
    : /ライセンス/.test(category) ? 'license'
    : /制作/.test(category) ? 'production'
    : /GM報酬|社員|給与|人件費/.test(category) ? 'people'
    : /家賃|光熱|電気|ガス|水道|通信/.test(category) ? 'place'
    : 'other'
  return EXPENSE_GROUPS.find(group => group.key === key)!
}

/** まとまりの順に並べ替える（まとまりの中の順は変えない） */
export const orderByExpenseGroup = <T extends { category: string }>(rows: T[]): T[] =>
  EXPENSE_GROUPS.flatMap(group => rows.filter(row => expenseGroupOf(row.category).key === group.key))

export const groupCalcItems = (calcItems: Array<[string, number]>): Array<[string, number]> => {
  const grouped = new Map<string, number>()
  for (const [category, amount] of calcItems) {
    const name = CALC_TO_ACTUAL_CATEGORY[category] ?? category
    grouped.set(name, (grouped.get(name) ?? 0) + amount)
  }
  return [...grouped]
}

/**
 * 計算上の支出と実際の支出を、項目名が同じものだけ横に並べる（分け方が違うものは無理に対応させない）。
 * 計算上の項目を先に（入れた順）、実際にしか無い項目をその後ろに金額の大きい順で並べる。
 */
export function buildExpenseComparison(calcItems: Array<[string, number]>, actualItems: Array<[string, number]>): ExpenseComparisonRow[] {
  calcItems = groupCalcItems(calcItems)
  const actual = new Map(actualItems)
  const calcNames = new Set(calcItems.map(([category]) => category))
  return orderByExpenseGroup([
    ...calcItems.map(([category, amount]) => ({ category, calc: amount, actual: actual.get(category) ?? null })),
    ...actualItems.filter(([category]) => !calcNames.has(category)).map(([category, amount]) => ({ category, calc: null, actual: amount })),
  ])
}
