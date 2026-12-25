import { describe, expect, it } from 'vitest'
import { addDaysToDate, areaPath, cityOfAddress, formatEventDateJst, storeArea, todayJst } from './storeArea'

describe('店舗のエリア', () => {
  it('住所から区市町村を取る', () => {
    expect(cityOfAddress('東京都新宿区高田馬場4-2-31', '東京都')).toBe('新宿区')
    expect(cityOfAddress('埼玉県さいたま市大宮区大宮町3-15', '埼玉県')).toBe('さいたま市大宮区')
    expect(cityOfAddress('三重県四日市市諏訪町1-1', '三重県')).toBe('四日市市')
    expect(cityOfAddress('千葉県市川市八幡1-1', '千葉県')).toBe('市川市')
    expect(cityOfAddress('東京都豊島区北大塚2-8-8', '東京都')).toBe('豊島区')
    expect(cityOfAddress('東京都八王子市旭町1', '東京都')).toBe('八王子市')
    expect(cityOfAddress(null, '東京都')).toBeNull()
  })
  it('店舗のエリアと URL', () => {
    expect(storeArea({ address: '東京都新宿区百人町2-23-7' })).toEqual({ prefecture: '東京都', city: '新宿区' })
    expect(storeArea({ address: '' })).toBeNull()
    expect(areaPath('東京都', '新宿区')).toBe('/area/%E6%9D%B1%E4%BA%AC%E9%83%BD/%E6%96%B0%E5%AE%BF%E5%8C%BA')
  })
  it('日付は JST で、時刻帯に左右されない', () => {
    expect(formatEventDateJst('2026-12-12', '20:00:00')).toBe('12/12(土) 20:00')
    expect(todayJst(new Date('2026-11-30T16:00:00Z'))).toBe('2026-12-01')
    expect(addDaysToDate('2026-12-25', 10)).toBe('2027-01-04')
  })
})
