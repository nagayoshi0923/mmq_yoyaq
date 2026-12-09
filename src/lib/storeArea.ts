/**
 * 店舗のエリア（都道府県・区市町村）とエリアページの URL（#1361、2026-11-30 えいきち判断「まず自動、あとで駅名を足す」）。
 * エリアは住所から自動で取る。駅名・町名のページはあとで手で足す。
 * 画面（SPA）と事前描画（api/seo.ts・api/sitemap.ts）で同じ決め方を使うため、ここは別名の import を使わない。
 */
import { storePrefecture, type StoreAreaSource } from './publicStoreName.js'

export interface StoreArea {
  prefecture: string
  /** 区市町村（政令市は「さいたま市大宮区」のように区まで）。取れなければ null */
  city: string | null
}

/** 住所の都道府県のあとから、区市町村を取る（「新宿区高田馬場…」→「新宿区」、「さいたま市大宮区…」→「さいたま市大宮区」） */
export function cityOfAddress(address: string | null | undefined, prefecture: string | null): string | null {
  if (!address) return null
  let rest = address.trim()
  if (prefecture && rest.startsWith(prefecture)) rest = rest.slice(prefecture.length)
  rest = rest.replace(/^[\s　]+/, '')
  // 郡部（「〇〇郡〇〇町」）は町村まで
  const gun = rest.match(/^(.+?郡.+?[町村])/)
  if (gun) return gun[1]
  // 政令市は区まで。「四日市市」「市川市」のように「市」を含む市名は、続く「市」までを市名にする
  const city = rest.match(/^(.+?市)(市)?/)
  if (city) {
    const name = city[1] + (city[2] ?? '')
    const ward = rest.slice(name.length).match(/^(.+?区)/)
    return ward && ward[1].length <= 5 ? name + ward[1] : name
  }
  const ward = rest.match(/^(.+?[区町村])/)
  return ward ? ward[1] : null
}

export function storeArea(store: StoreAreaSource): StoreArea | null {
  const prefecture = storePrefecture(store)
  if (!prefecture) return null
  return { prefecture, city: cityOfAddress(store.address, prefecture) }
}

/** エリアページの URL（/area/東京都 、/area/東京都/新宿区） */
export function areaPath(prefecture: string, city?: string | null): string {
  return `/area/${encodeURIComponent(prefecture)}${city ? `/${encodeURIComponent(city)}` : ''}`
}

/** 店舗ページの URL（/{組織}/store/{店舗ID}） */
export function storePagePath(organizationSlug: string, storeId: string): string {
  return `/${encodeURIComponent(organizationSlug)}/store/${encodeURIComponent(storeId)}`
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']

/** 公演日（YYYY-MM-DD・JST の日付）と開始時刻を「12/12(土) 20:00」に。端末の時刻帯に左右されない */
export function formatEventDateJst(date: string, startTime?: string | null): string {
  const [y, m, d] = date.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${m}/${d}(${weekday})${startTime ? ` ${startTime.slice(0, 5)}` : ''}`
}

/** 今日の日付（JST、YYYY-MM-DD） */
export function todayJst(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)
}

/** JST の日付に日数を足す */
export function addDaysToDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}
