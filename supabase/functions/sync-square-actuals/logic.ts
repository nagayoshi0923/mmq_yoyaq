// Square の売上・カード手数料・資金調達の返済額を、月ごとの「実際の入出金」の行に直す（Deno に依存しない部分）。
// 項目名は手入力していたものと同じにする（同じ名前の手入力の行を Square の行に置き換えて二重を防ぐ）。

export interface SquareActualItem {
  /** discount は「入金からすでに引かれた割引」。合計や利益には足さない（見るだけ） */
  kind: 'income' | 'expense' | 'discount'
  category: string
  amount: number
  note: string | null
}

/** 売った店によらず別の店に数える作品（えいきち 2026-12-30「レガストリアは大塚にカウントして」）。 */
export const ITEM_STORE_OVERRIDES: Array<{ itemKeyword: string; storeName: string }> = [
  { itemKeyword: 'レガストリア', storeName: '大塚' },
]

export const CARD_FEE_CATEGORY = 'カード手数料（Square）'
export const CAPITAL_CATEGORY = 'Square資金調達の返済'

/** 「大久保店」→「大久保」。項目名は「大久保（Square）」。 */
export function storeShortName(locationName: string): string {
  const name = locationName.trim()
  return name.endsWith('店') && name.length > 1 ? name.slice(0, -1) : name
}

export function incomeCategory(locationName: string): string {
  return `${storeShortName(locationName)}（Square）`
}

/** JST の年月（'2026-12'）から、その月の初日と末日（'2026-12-01', '2026-12-31'）。 */
export function monthRange(ym: string): { first: string; last: string } {
  const [y, m] = ym.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const mm = String(m).padStart(2, '0')
  return { first: `${y}-${mm}-01`, last: `${y}-${mm}-${String(lastDay).padStart(2, '0')}` }
}

/** JST の月の始まりと終わり（UTC の ISO 文字列、終わりは翌月1日 0:00 JST）。 */
export function monthUtcBounds(ym: string): { start: string; end: string } {
  const [y, m] = ym.split('-').map(Number)
  const start = new Date(Date.UTC(y, m - 1, 1) - 9 * 3600 * 1000)
  const end = new Date(Date.UTC(y, m, 1) - 9 * 3600 * 1000)
  return { start: start.toISOString(), end: end.toISOString() }
}

/** 取り込む月: 今月。月の初め7日間は前の月も（遅れて入る返済・返金を拾う）。 */
export function monthsToSync(now: Date): string[] {
  const jst = new Date(now.getTime() + 9 * 3600 * 1000)
  const y = jst.getUTCFullYear()
  const m = jst.getUTCMonth() + 1
  const current = `${y}-${String(m).padStart(2, '0')}`
  if (jst.getUTCDate() > 7) return [current]
  const prevY = m === 1 ? y - 1 : y
  const prevM = m === 1 ? 12 : m - 1
  return [`${prevY}-${String(prevM).padStart(2, '0')}`, current]
}

export interface CapitalEntry {
  locationName: string
  effectiveAt: string
  amount: number // Square の明細の金額（返済はマイナス）
}

/**
 * Square の割引の名前から項目を決める（えいきち 12/30「クラファンのディスカウントの項目も作って＞5000円のやつ」「1000クーポンはポイントカードのやつ」）。
 */
// Square の割引の名前ごとに分ける（バックオフィスの DiscountsAndComps の集計と同じ分け方、2026-12-30）。
// 回数券=クラファンの5,000円券、ポイントカード=1,000円券（えいきち）。Square の「クーポン」は1回1,000円の別の割引で、MMQのクーポンとは結びつけない。
export const CROWDFUNDING_DISCOUNT_CATEGORY = '回数券（クラファン5,000円券）'
export const POINT_CARD_DISCOUNT_CATEGORY = 'ポイントカード（1,000円券）'
export const SQUARE_COUPON_DISCOUNT_CATEGORY = 'クーポン（Squareの1,000円割引）'
export const STAFF_DISCOUNT_CATEGORY = 'スタッフ参加'
export const OPEN_DISCOUNT_CATEGORY = '任意の割引'
export const ADJUST_500_DISCOUNT_CATEGORY = '調整用500'
export const OTHER_DISCOUNT_CATEGORY = 'その他の割引'

export function discountCategory(name: string, faceAmount: number | null): string {
  const n = (name ?? '').trim()
  if (/回数券/.test(n) || faceAmount === 5000) return CROWDFUNDING_DISCOUNT_CATEGORY
  if (/ポイントカード/.test(n)) return POINT_CARD_DISCOUNT_CATEGORY
  if (/^クーポン$/.test(n)) return SQUARE_COUPON_DISCOUNT_CATEGORY
  if (/スタッフ/.test(n)) return STAFF_DISCOUNT_CATEGORY
  if (/任意/.test(n)) return OPEN_DISCOUNT_CATEGORY
  if (/調整用\s*500/.test(n)) return ADJUST_500_DISCOUNT_CATEGORY
  return OTHER_DISCOUNT_CATEGORY
}

export interface AppliedDiscount {
  name: string
  faceAmount: number | null // 券の額面（定額の割引のとき）
  applied: number // 実際に引いた額
}

export function buildDiscountItems(discounts: AppliedDiscount[]): SquareActualItem[] {
  const totals = new Map<string, { amount: number; count: number }>()
  for (const d of discounts) {
    const applied = Math.round(Math.abs(d.applied))
    if (applied <= 0) continue
    const category = discountCategory(d.name, d.faceAmount)
    const cur = totals.get(category) ?? { amount: 0, count: 0 }
    totals.set(category, { amount: cur.amount + applied, count: cur.count + 1 })
  }
  const order = [CROWDFUNDING_DISCOUNT_CATEGORY, POINT_CARD_DISCOUNT_CATEGORY, SQUARE_COUPON_DISCOUNT_CATEGORY, STAFF_DISCOUNT_CATEGORY, OPEN_DISCOUNT_CATEGORY, ADJUST_500_DISCOUNT_CATEGORY, OTHER_DISCOUNT_CATEGORY]
  return order
    .filter((category) => totals.has(category))
    .map((category) => ({
      kind: 'discount' as const,
      category,
      amount: totals.get(category)!.amount,
      note: `Squareで使われた割引 ${totals.get(category)!.count}件。入金からはすでに引かれている`,
    }))
}

const yenFormat = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 0 })
const yen = (n: number) => yenFormat.format(n)

export function buildSquareItems(input: {
  ym: string
  salesByLocation: Array<{ locationName: string; amount: number }>
  /** ITEM_STORE_OVERRIDES の作品の売上（売った店ごと）。その店から引いて決まった店へ足す */
  overrideSales?: Array<{ locationName: string; storeName: string; amount: number }>
  feeAmount: number // Square の値（手数料はマイナス）
  capitalEntries: CapitalEntry[]
}): SquareActualItem[] {
  const items: SquareActualItem[] = []
  const income = new Map<string, number>()
  for (const row of input.salesByLocation) {
    if (!row.locationName) continue
    const category = incomeCategory(row.locationName)
    income.set(category, (income.get(category) ?? 0) + Math.round(row.amount))
  }
  for (const row of input.overrideSales ?? []) {
    const from = incomeCategory(row.locationName)
    const to = incomeCategory(row.storeName)
    if (from === to) continue
    const amount = Math.round(row.amount)
    income.set(from, (income.get(from) ?? 0) - amount)
    income.set(to, (income.get(to) ?? 0) + amount)
  }
  for (const [category, amount] of income) {
    if (amount !== 0) items.push({ kind: 'income', category, amount, note: 'Squareの受取額（手数料・返済の天引き前）' })
  }

  const fee = Math.round(Math.abs(input.feeAmount))
  if (fee > 0) {
    items.push({ kind: 'expense', category: CARD_FEE_CATEGORY, amount: fee, note: 'Squareのカード決済手数料。入金前に差し引かれる（銀行の出金ではない）' })
  }

  const { start, end } = monthUtcBounds(input.ym)
  const byStore = new Map<string, number>()
  for (const entry of input.capitalEntries) {
    if (entry.effectiveAt < start || entry.effectiveAt >= end) continue
    const store = storeShortName(entry.locationName)
    byStore.set(store, (byStore.get(store) ?? 0) + Math.abs(Math.round(entry.amount)))
  }
  const capital = [...byStore.values()].reduce((a, b) => a + b, 0)
  if (capital > 0) {
    const detail = [...byStore.entries()].sort((a, b) => b[1] - a[1]).map(([s, v]) => `${s}${yen(v)}`).join('、')
    items.push({ kind: 'expense', category: CAPITAL_CATEGORY, amount: capital, note: `Squareの資金調達の返済。カード売上から天引き（銀行の出金ではない）。${detail}` })
  }
  return items
}
