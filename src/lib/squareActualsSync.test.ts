import { describe, expect, it } from 'vitest'
import {
  buildDiscountItems,
  buildSquareItems,
  incomeCategory,
  monthRange,
  monthUtcBounds,
  monthsToSync,
} from '../../supabase/functions/sync-square-actuals/logic'

describe('Square の自動取り込み（月ごとの実際の入出金）', () => {
  it('項目名は手入力していたものと同じ「大久保（Square）」にする', () => {
    expect(incomeCategory('大久保店')).toBe('大久保（Square）')
    expect(incomeCategory('フォレスト')).toBe('フォレスト（Square）')
    expect(incomeCategory('高田馬場')).toBe('高田馬場（Square）')
  })

  it('月の範囲は JST で数える', () => {
    expect(monthRange('2026-02')).toEqual({ first: '2026-02-01', last: '2026-02-28' })
    expect(monthUtcBounds('2026-12')).toEqual({ start: '2026-11-30T15:00:00.000Z', end: '2026-12-31T15:00:00.000Z' })
  })

  it('月の初め7日間は前の月も取り込む', () => {
    expect(monthsToSync(new Date('2026-12-29T19:00:00Z'))).toEqual(['2026-12'])
    expect(monthsToSync(new Date('2026-12-31T16:00:00Z'))).toEqual(['2026-12', '2027-01'])
    expect(monthsToSync(new Date('2027-01-08T15:00:00Z'))).toEqual(['2027-01'])
  })

  it('売上は店ごと、手数料と返済額は支出にまとめ、返済は月の中の分だけ数える', () => {
    const items = buildSquareItems({
      ym: '2026-12',
      salesByLocation: [
        { locationName: '大宮店', amount: 116000 },
        { locationName: 'フォレスト', amount: 2646000 },
      ],
      feeAmount: -120973,
      capitalEntries: [
        { locationName: '大宮店', effectiveAt: '2026-12-13T05:01:40.000Z', amount: -588 },
        { locationName: '大宮店', effectiveAt: '2026-12-13T05:00:40.000Z', amount: -588 },
        { locationName: '高田馬場', effectiveAt: '2026-12-31T16:00:00.000Z', amount: -999 }, // 1月（JST）
        { locationName: '高田馬場', effectiveAt: '2026-11-30T15:30:00.000Z', amount: -100 }, // 12/1 0:30 JST
      ],
    })
    expect(items).toEqual([
      { kind: 'income', category: '大宮（Square）', amount: 116000, note: expect.any(String) },
      { kind: 'income', category: 'フォレスト（Square）', amount: 2646000, note: expect.any(String) },
      { kind: 'expense', category: 'カード手数料（Square）', amount: 120973, note: expect.any(String) },
      { kind: 'expense', category: 'Square資金調達の返済', amount: 1276, note: expect.stringContaining('大宮1,176、高田馬場100') },
    ])
  })
})

describe('割引の項目', () => {
  it('回数券（5,000円券）はクラファン、ポイントカード、Squareのクーポン、スタッフ参加、任意の割引、調整用500を名前ごとに分ける', () => {
    const items = buildDiscountItems([
      { name: '共通回数券 — C2QF', faceAmount: 5000, applied: 4500 },
      { name: '次回ご来店時に、¥5,000オフを進呈', faceAmount: 5000, applied: 5000 },
      { name: 'ポイントカード利用', faceAmount: 1000, applied: 1000 },
      { name: 'クーポン', faceAmount: 1000, applied: 1000 },
      { name: 'スタッフ参加', faceAmount: null, applied: 7000 },
      { name: '調整用500', faceAmount: 500, applied: 500 },
      { name: '任意の割引', faceAmount: null, applied: 800 },
      { name: 'なぞの割引', faceAmount: null, applied: 300 },
    ])
    expect(items.map(i => [i.kind, i.category, i.amount])).toEqual([
      ['discount', '回数券（クラファン5,000円券）', 9500],
      ['discount', 'ポイントカード（1,000円券）', 1000],
      ['discount', 'クーポン（Squareの1,000円割引）', 1000],
      ['discount', 'スタッフ参加', 7000],
      ['discount', '任意の割引', 800],
      ['discount', '調整用500', 500],
      ['discount', 'その他の割引', 300],
    ])
  })
})

describe('売った店によらず大塚に数える作品', () => {
  it('レガストリアの売上は売った店から引いて大塚へ足す（合計は変わらない）', () => {
    const items = buildSquareItems({
      ym: '2026-12',
      salesByLocation: [
        { locationName: '高田馬場', amount: 1673300 },
        { locationName: '大塚店', amount: 941700 },
      ],
      overrideSales: [
        { locationName: '高田馬場', storeName: '大塚', amount: 600000 },
        { locationName: '大塚店', storeName: '大塚', amount: 586000 },
      ],
      feeAmount: 0,
      capitalEntries: [],
    })
    expect(items.map(i => [i.category, i.amount])).toEqual([
      ['高田馬場（Square）', 1073300],
      ['大塚（Square）', 1541700],
    ])
  })
})

describe('いつ時点の数字か', () => {
  it('Square の取り込み時刻と手入力の更新時刻を並べる', async () => {
    const { actualsFreshnessText } = await import('./api/monthlyActualFreshness')
    const rows = [
      { month: '2026-12-01', kind: 'income' as const, category: '大宮（Square）', amount: 1, note: null, source: 'square' as const, synced_at: '2026-12-29T20:07:00Z', updated_at: '2026-12-29T20:07:00Z' },
      { month: '2026-12-01', kind: 'expense' as const, category: '家賃', amount: 1, note: null, source: 'manual' as const, updated_at: '2026-12-29T07:20:00Z' },
    ]
    expect(actualsFreshnessText(rows, v => v)).toBe('Square 2026-12-29T20:07:00Z 時点・手入力 2026-12-29T07:20:00Z 更新')
    expect(actualsFreshnessText([], v => v)).toBe('')
  })
})
