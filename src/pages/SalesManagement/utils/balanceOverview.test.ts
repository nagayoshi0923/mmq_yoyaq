import { describe, expect, it } from 'vitest'
import { buildExpenseComparison, sumByCategory } from './balanceOverview'

describe('売上ページの支出の並べ方', () => {
  it('項目名が同じものだけ横に並べ、実際にしか無い項目は後ろに出す', () => {
    const rows = buildExpenseComparison(
      [['ライセンス料', 900], ['GM報酬', 1200], ['家賃', 700]],
      [['給与・GM報酬', 2000], ['ライセンス料', 1500], ['家賃', 880], ['返済額', 200]],
    )
    expect(rows).toEqual([
      { category: 'ライセンス料', calc: 900, actual: 1500 },
      { category: 'GM報酬', calc: 1200, actual: null },
      { category: '家賃', calc: 700, actual: 880 },
      { category: '給与・GM報酬', calc: null, actual: 2000 },
      { category: '返済額', calc: null, actual: 200 },
    ])
  })

  it('同じ項目は合計し、金額の大きい順にする', () => {
    expect(sumByCategory([{ category: '家賃', amount: 10 }, { category: '印刷', amount: 30 }, { category: '家賃', amount: 25 }]))
      .toEqual([['家賃', 35], ['印刷', 30]])
  })
})

describe('計算上の項目名を実際の項目名にそろえる', () => {
  it('光熱費と電気代は水道光熱費にまとめ、GM報酬と社員1〜3は分けたまま並べる', () => {
    const rows = buildExpenseComparison(
      [['GM報酬', 500000], ['光熱費', 30000], ['電気代', 30000], ['社員1', 300000]],
      [['GM報酬', 520000], ['水道光熱費', 23127], ['社員1', 300000]],
    )
    expect(rows).toEqual([
      { category: 'GM報酬', calc: 500000, actual: 520000 },
      { category: '水道光熱費', calc: 60000, actual: 23127 },
      { category: '社員1', calc: 300000, actual: 300000 },
    ])
  })
})

describe('Square の項目を並べる', () => {
  it('支出は Square の項目を後ろにまとめる', () => {
    const rows = buildExpenseComparison(
      [['GM報酬', 100]],
      [['Square資金調達の返済', 300], ['家賃', 200], ['カード手数料（Square）', 50]],
    )
    expect(rows.map(r => r.category)).toEqual(['GM報酬', '家賃', 'Square資金調達の返済', 'カード手数料（Square）'])
  })
})
