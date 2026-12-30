import { describe, expect, it } from 'vitest'
import { buildExpenseComparison, sumByCategory, splitIncomeByPerformance } from './balanceOverview'

describe('売上ページの支出の並べ方', () => {
  it('項目名が同じものだけ横に並べ、まとまり（ライセンス・人件費・家賃…）の順に出す', () => {
    const rows = buildExpenseComparison(
      [['ライセンス料', 900], ['GM報酬', 1200], ['家賃', 700]],
      [['給与・GM報酬', 2000], ['ライセンス料', 1500], ['家賃', 880], ['返済額', 200]],
    )
    expect(rows).toEqual([
      { category: 'ライセンス料', calc: 900, actual: 1500 },
      { category: 'GM報酬', calc: 1200, actual: null },
      { category: '給与・GM報酬', calc: null, actual: 2000 },
      { category: '家賃', calc: 700, actual: 880 },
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
      { category: '社員1', calc: 300000, actual: 300000 },
      { category: '水道光熱費', calc: 60000, actual: 23127 },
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

  it('制作費・ライセンス・人件費・家賃光熱費・その他・Square の順にまとめ、知らない名前はその他に入れる', () => {
    const rows = buildExpenseComparison(
      [['ライセンス料', 10], ['GM報酬', 20], ['制作費・調整', 30], ['家賃', 40]],
      [['なぞの項目', 5], ['制作費', 25], ['ライセンス購入', 7], ['カード手数料（Square）', 3], ['社員1', 300]],
    )
    expect(rows.map(r => r.category)).toEqual(['制作費・調整', '制作費', 'ライセンス料', 'ライセンス購入', 'GM報酬', '社員1', '家賃', 'なぞの項目', 'カード手数料（Square）'])
  })
})

describe('実際の入金を公演と公演以外に分ける', () => {
  it('Square の店の行は公演、BOOTH や他店のライセンス料は公演以外', () => {
    const r = splitIncomeByPerformance([
      { category: '大塚（Square）', amount: 1541700 },
      { category: 'BOOTH', amount: 68904 },
      { category: '他店のライセンス料', amount: 427000 },
      { category: '高田馬場（Square）', amount: 1073300 },
    ])
    expect(r.performanceTotal).toBe(2615000)
    expect(r.otherTotal).toBe(495904)
    expect(r.other.map(row => row.category)).toEqual(['BOOTH', '他店のライセンス料'])
  })
})
