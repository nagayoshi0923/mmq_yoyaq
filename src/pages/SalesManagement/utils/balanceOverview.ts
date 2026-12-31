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
 * 支出の表のまとまりと並び。
 * えいきち 12/30「ライセンス GM報酬 社員の人件費 家賃 それ以外の項目が変動費でそれらがわかるようにして、制作費のちかくに」:
 * 「変動費」（それ以外）を制作費から始めて並べ、その下に「主な費用」（ライセンス・GM報酬・社員・家賃）。それぞれ合計を出す。
 * えいきち 12/30 10:58「変動費を一番上に」。12/31 5:04「支出の欄、固定費と変動費でわかりやすくして」→「主な費用」を「固定費」と呼び、表の上に両方の合計を並べる。
 * 変動費の中はバックオフィスの仕分け表の順（作品・店舗・買い物など・サービス・手数料・その他・返済。「支出、近い項目ごとに並ぶようにして」）。
 * 金額順ではなく、まとまりの中も names の順。知らない名前は合う言葉のまとまり、無ければ「その他」（表から消えない・合計から漏れない）。
 */
export type ExpenseSection = 'main' | 'variable'
export const EXPENSE_SECTIONS: Array<{ key: ExpenseSection; label: string }> = [
  { key: 'variable', label: '変動費（固定費以外）' },
  { key: 'main', label: '固定費（公演のライセンス・社員・家賃・水道光熱費・通信費）' },
]
/** 変動費と固定費の色（えいきち 12/31「変動費固定費でカードの色分けて、支出内でもどこまでが変動費なのかわかりやすく」） */
export const EXPENSE_SECTION_STYLE: Record<ExpenseSection, { card: string; band: string; edge: string; dot: string; body: string }> = {
  // えいきち 12/31「色を使いすぎだし、オレンジと青にして」: 変動費=オレンジ、固定費=青の2色だけ
  variable: { card: 'border-orange-300 bg-orange-50 dark:border-orange-800 dark:bg-orange-950/30', band: 'bg-orange-100 text-orange-900 dark:bg-orange-900/40 dark:text-orange-100', edge: 'border-orange-400 dark:border-orange-700', dot: 'bg-orange-400', body: 'bg-orange-50 dark:bg-orange-950/30' },
  main: { card: 'border-blue-300 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/30', band: 'bg-blue-100 text-blue-900 dark:bg-blue-900/40 dark:text-blue-100', edge: 'border-blue-400 dark:border-blue-700', dot: 'bg-blue-500', body: 'bg-blue-50 dark:bg-blue-950/30' },
}
export interface ExpenseGroup {
  key: 'license' | 'licenseOther' | 'gm' | 'people' | 'rent' | 'production' | 'works' | 'store' | 'utilities' | 'shopping' | 'service' | 'fee' | 'other' | 'repay'
  section: ExpenseSection
  label: string
  dotClass: string
  /** まとまりの中の並び（この名前の順。ない名前は後ろ） */
  names: string[]
  /** names に無い名前をこのまとまりに入れる言葉 */
  match?: RegExp
}
export const EXPENSE_GROUPS: ExpenseGroup[] = [
  { key: 'production', section: 'variable', label: '制作費', dotClass: 'bg-orange-500', names: ['制作費', '制作費・調整'], match: /制作/ },
  // えいきち 12/30「ライセンスは公演で予定されてるもの以外は変動費にいれて」「他店の分とかも分けて」
  { key: 'licenseOther', section: 'variable', label: 'ライセンス（公演以外：他店・BOOTH・グッズ・購入の分など）', dotClass: 'bg-purple-300', names: ['ライセンス料（他店の分）', 'ライセンス料（BOOTHの分）', 'ライセンス料（グッズの分）', 'ライセンス料（BOOTH・グッズの分）', 'ライセンス料（公演以外）', 'ライセンス購入'], match: /^ライセンス料（|他店|ライセンス.*購入|買取|BOOTH|グッズ/ },
  // えいきち 12/31「社員は固定費だけど、GM報酬は変動だ」
  { key: 'gm', section: 'variable', label: 'GM報酬', dotClass: 'bg-blue-300', names: ['GM報酬'], match: /GM報酬/ },
  { key: 'works', section: 'variable', label: '印刷・仕入れ', dotClass: 'bg-purple-300', names: ['印刷', '仕入れ'], match: /印刷|仕入|FC料金/ },
  { key: 'store', section: 'variable', label: '店舗', dotClass: 'bg-green-400', names: ['大宮店の月次清算'], match: /月次清算|フランチャイズ店/ },
  { key: 'shopping', section: 'variable', label: '買い物など', dotClass: 'bg-amber-400', names: ['備品・消耗品', '生活用品・食品', '雑費', '出張費'], match: /備品|消耗品|生活用品|雑費|出張/ },
  { key: 'service', section: 'variable', label: 'サービス', dotClass: 'bg-sky-400', names: ['ソフト・サービス', 'サブスク', '税理士報酬'], match: /ソフト|サブスク|税理士/ },
  { key: 'fee', section: 'variable', label: '手数料（カード手数料は売上から天引き・銀行の出金ではない）', dotClass: 'bg-slate-400', names: ['カード手数料（Square）', '手数料'], match: /手数料/ },
  { key: 'other', section: 'variable', label: 'その他', dotClass: 'bg-muted-foreground/40', names: ['現金引き出し', 'その他'] },
  { key: 'repay', section: 'variable', label: '返済（Square資金調達の返済は売上から天引き・銀行の出金ではない）', dotClass: 'bg-rose-400', names: ['Square資金調達の返済', '事業者返済', '借入金の返済'], match: /返済/ },
  { key: 'license', section: 'main', label: 'ライセンス（公演の分）', dotClass: 'bg-purple-500', names: ['ライセンス料'], match: /ライセンス/ },
  { key: 'people', section: 'main', label: '社員', dotClass: 'bg-blue-500', names: ['社員1', '社員2', '社員3', '社員4'], match: /社員|給与|人件費/ },
  { key: 'rent', section: 'main', label: '家賃', dotClass: 'bg-green-600', names: ['家賃'], match: /家賃/ },
  // えいきち 12/31「水道光熱費・通信費 こっち固定費」
  { key: 'utilities', section: 'main', label: '水道光熱費・通信費', dotClass: 'bg-green-400', names: ['水道光熱費', '通信費'], match: /光熱|電気|ガス|水道|通信/ },
]

/** 制作費の行（作品のまとまりの中でオレンジにして合計を出す） */
export const isProductionCategory = (category: string) => /制作/.test(category)
export const PRODUCTION_ROW_CLASS = 'bg-orange-50 dark:bg-orange-950/30'

export function expenseGroupOf(category: string): ExpenseGroup {
  return EXPENSE_GROUPS.find(group => group.names.includes(category))
    ?? EXPENSE_GROUPS.find(group => group.match?.test(category))
    ?? EXPENSE_GROUPS.find(group => group.key === 'other')!
}

/** まとまりの順、まとまりの中は names の順（ない名前は元の順のまま後ろ）に並べ替える */
export const orderByExpenseGroup = <T extends { category: string }>(rows: T[]): T[] =>
  EXPENSE_GROUPS.flatMap(group => {
    const inGroup = rows.filter(row => expenseGroupOf(row.category).key === group.key)
    const rank = (category: string) => { const i = group.names.indexOf(category); return i < 0 ? group.names.length : i }
    return inGroup.map((row, index) => ({ row, index })).sort((a, b) => rank(a.row.category) - rank(b.row.category) || a.index - b.index).map(({ row }) => row)
  })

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
