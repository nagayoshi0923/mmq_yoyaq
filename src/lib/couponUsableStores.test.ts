import { describe, expect, it } from 'vitest'
import { couponUsableStores } from './couponUsableStores'

const stores = [
  { id: 'a', name: 'クインズワルツ高田馬場店', region: '東京都' },
  { id: 'b', name: '仮設店①', public_name: 'フォレスト①', region: '東京都' },
  { id: 'c', name: 'クインズワルツ埼玉大宮店', region: '埼玉県' },
  { id: 'd', name: '馬場オフィス(レンタルスペース)', public_name: '馬場(レ)', ownership_type: 'office', region: '東京都' },
  { id: 'e', name: '臨時会場1', is_temporary: true },
  { id: 'f', name: '閉店した店', status: 'inactive', region: '東京都' },
  { id: 'g', name: '一時休業の店', status: 'temporarily_closed', region: '神奈川県' },
  { id: 'h', name: '閉鎖した店', status: 'closed', region: '千葉県' },
  { id: 'i', name: 'クインズワルツ大久保店', status: 'active', region: '東京都' },
]

describe('クーポンを使える店舗の表示', () => {
  it('全店舗のクーポンは数を出さず「全店舗（地域）」、一覧は馬場(レ)を含め臨時会場・休止中を除く', () => {
    expect(couponUsableStores('クインズワルツ', stores)).toEqual({
      label: 'クインズワルツの全店舗（東京・埼玉）',
      storeNames: ['高田馬場店', 'フォレスト①', '埼玉大宮店', '馬場(レ)', '大久保店'],
    })
  })
  it('対象店舗を絞ったクーポンは店舗名（お客様向けの名前）を並べる', () => {
    expect(couponUsableStores('クインズワルツ', stores, ['a', 'b'])).toEqual({ label: 'クインズワルツ（高田馬場店・フォレスト①）', storeNames: [] })
  })
  it('店舗が読めないときは組織名だけ', () => {
    expect(couponUsableStores('クインズワルツ札幌店', []).label).toBe('クインズワルツ札幌店の店舗')
  })
  it('対象店舗の指定があるのに一致する店舗が無いときは「全店舗」にせず「確認中」と出す（監査 C1）', () => {
    expect(couponUsableStores('クインズワルツ', stores, ['zz'])).toEqual({ label: '利用できる店舗を確認中です', storeNames: [] })
    expect(couponUsableStores('クインズワルツ', [], ['a'])).toEqual({ label: '利用できる店舗を確認中です', storeNames: [] })
  })
  it('一時休業・閉鎖の店舗は数えず、地域にも足さない（#1071）', () => {
    const r = couponUsableStores('クインズワルツ', stores)
    expect(r.storeNames).not.toContain('一時休業の店')
    expect(r.storeNames).not.toContain('閉鎖した店')
    expect(r.label).not.toContain('神奈川')
    expect(r.label).not.toContain('千葉')
  })
  it('対象指定が空配列・null なら全店舗として扱う', () => {
    expect(couponUsableStores('クインズワルツ', stores, []).label).toBe('クインズワルツの全店舗（東京・埼玉）')
    expect(couponUsableStores('クインズワルツ', stores, null).label).toBe('クインズワルツの全店舗（東京・埼玉）')
  })
})
