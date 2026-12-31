import { describe, expect, it } from 'vitest'
import { buildExpenseComparison, expenseGroupOf, sumByCategory, splitIncomeByPerformance } from './balanceOverview'

describe('売上ページの支出の並べ方', () => {
  it('項目名が同じものだけ横に並べ、まとまり（ライセンス・人件費・家賃…）の順に出す', () => {
    const rows = buildExpenseComparison(
      [['ライセンス料', 900], ['GM報酬', 1200], ['家賃', 700]],
      [['給与・GM報酬', 2000], ['ライセンス料', 1500], ['家賃', 880], ['返済額', 200]],
    )
    expect(rows).toEqual([
      { category: 'GM報酬', calc: 1200, actual: null },
      { category: '給与・GM報酬', calc: null, actual: 2000 },
      { category: '返済額', calc: null, actual: 200 },
      { category: 'ライセンス料', calc: 900, actual: 1500 },
      { category: '家賃', calc: 700, actual: 880 },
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
    expect(rows.map(r => r.category)).toEqual(['GM報酬', 'カード手数料（Square）', 'Square資金調達の返済', '家賃'])
  })

  it('変動費を制作費から順に上に（GM報酬は変動費）、固定費（ライセンス・社員・家賃）をその下に並べる（金額順ではない）', () => {
    const rows = buildExpenseComparison(
      [['ライセンス料', 10], ['GM報酬', 20], ['制作費・調整', 30], ['家賃', 40]],
      [['なぞの項目', 5], ['借入金の返済', 9], ['制作費', 25], ['ライセンス購入', 7], ['カード手数料（Square）', 3], ['社員1', 300],
        ['雑費', 1], ['税理士報酬', 2], ['事業者返済', 8], ['Square資金調達の返済', 6], ['現金引き出し', 4], ['印刷', 11]],
    )
    expect(rows.map(r => r.category)).toEqual([
      '制作費', '制作費・調整', 'ライセンス購入', 'GM報酬', '印刷',
      '雑費',
      '税理士報酬',
      'カード手数料（Square）',
      '現金引き出し', 'なぞの項目',
      'Square資金調達の返済', '事業者返済', '借入金の返済',
      'ライセンス料', '社員1', '家賃',
    ])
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

describe('固定費と変動費', () => {
  it('ライセンス・社員・家賃・水道光熱費・通信費は固定費、GM報酬とそれ以外は変動費（えいきち 12/31）', () => {
    expect(['ライセンス料', '社員2', '社員4', '家賃', '水道光熱費', '通信費'].map(c => expenseGroupOf(c).section)).toEqual(['main', 'main', 'main', 'main', 'main', 'main'])
    expect(expenseGroupOf('GM報酬').section).toBe('variable')
    expect(['ライセンス購入', 'ライセンス料（他店の分）', 'ライセンス料（BOOTH・グッズの分）', 'ライセンス料（BOOTHの分）', 'ライセンス料（グッズの分）', 'ライセンス料（公演以外）', 'ライセンス料（イベントの分）'].map(c => expenseGroupOf(c).key)).toEqual(['licenseOther', 'licenseOther', 'licenseOther', 'licenseOther', 'licenseOther', 'licenseOther', 'licenseOther'])
    expect(['制作費', '大宮店の月次清算', '雑費', '事業者返済', 'なぞの項目', 'カード手数料（Square）'].map(c => expenseGroupOf(c).section)).toEqual(['variable', 'variable', 'variable', 'variable', 'variable', 'variable'])
  })
})
