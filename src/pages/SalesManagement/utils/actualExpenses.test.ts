import { describe, expect, it } from 'vitest'
import { isWholeMonths, monthsInRange, parseExpenseLines } from './actualExpenses'

describe('実際の出金の補助', () => {
  it('期間に重なる月を年またぎでも返す', () => {
    expect(monthsInRange('2026-11-10', '2027-01-05')).toEqual(['2026-11-01', '2026-12-01', '2027-01-01'])
    expect(monthsInRange('2026-12-01', '2026-12-31')).toEqual(['2026-12-01'])
    expect(monthsInRange('', '2026-12-31')).toEqual([])
  })

  it('月の初日から月末までの期間だけを月単位とみなす', () => {
    expect(isWholeMonths('2026-11-01', '2026-11-30')).toBe(true)
    expect(isWholeMonths('2026-01-01', '2026-12-31')).toBe(true)
    expect(isWholeMonths('2028-02-01', '2028-02-29')).toBe(true)
    expect(isWholeMonths('2026-11-01', '2026-11-29')).toBe(false)
    expect(isWholeMonths('2026-11-02', '2026-11-30')).toBe(false)
  })

  it('タブ・カンマ・空白区切りの表を読み、同じ項目は合計する', () => {
    const { items, errors } = parseExpenseLines('項目\t金額\n家賃\t440,000円\t大久保・大塚\nGM報酬, ¥1,200,000\n備品 3000\n備品 2000 追加分\n')
    expect(errors).toEqual([])
    expect(items).toEqual([
      { category: '家賃', amount: 440000, note: '大久保・大塚' },
      { category: 'GM報酬', amount: 1200000, note: null },
      { category: '備品', amount: 5000, note: '追加分' },
    ])
  })

  it('読めない行は行番号つきで返す', () => {
    const { items, errors } = parseExpenseLines('家賃\n交通 -500\n')
    expect(items).toEqual([])
    expect(errors).toHaveLength(2)
    expect(errors[0]).toContain('1行目')
  })
})
