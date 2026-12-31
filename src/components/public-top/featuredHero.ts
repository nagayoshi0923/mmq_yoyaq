/**
 * MMQ 全体トップの「大きな作品画像」に出す作品を、週1回自動で選ぶ（えいきち 2026-12-26
 * 「作品画像ほしい、それを自動で更新する機能がほしい。クインズワルツ本店のものならば私の承認なしに定期的に更新してほしい」）。
 *
 * 決まり:
 * - 出すのは承認なしで入れ替えてよい組織（いまはクインズワルツ本店 = slug queens-waltz）の作品だけ。
 *   ほかの組織（札幌店・他店）の作品は、承認の仕組みができるまで出さない。
 * - キービジュアルがあり、その組織で予約を受け付けている空席ありの公演が読み込んだ範囲（今後 55 日）にある作品だけ。
 *   キャンペーン作品（カテゴリ「キャンペーン」）は下のキャンペーン欄に任せて出さない。
 * - 新作（リリース日・掲載日から 90 日以内）を先に最大 FEATURED_NEW_LIMIT 本、残りは週替わりの並びで埋める。
 *   その週の月曜（JST）だけで並びが決まるので、同じ週はだれが見ても同じ並び、月曜に入れ替わる。
 *   毎日ではなく週1回なのは、画像の縮小（Supabase の画像変換）が「その月に縮小した元画像の数」で数えられ、
 *   月100枚の無料枠に収めるため（毎日だと月120〜130枚で有料。えいきち 2026-12-29「週1回の入れ替えにする」）。
 */
import type { PublicPerformance } from '@/lib/publicPerformanceSearch'
import type { PlatformScenario } from '@/pages/PlatformTop/hooks/platformTopData'
import { isCampaignScenario } from './campaign'
import { compareNewArrivals, newArrivalDateIfNew } from './newArrivals'
import { addJstDays, getJstWeekdayIndex } from '@/utils/jstDate'

/** 承認なしで大きな作品画像に出してよい組織の slug */
export const FEATURED_AUTO_ORG_SLUGS: readonly string[] = ['queens-waltz']
/** 大きな作品画像に出す本数 */
export const FEATURED_LIMIT = 6
/** そのうち新作を先に出す本数の上限 */
export const FEATURED_NEW_LIMIT = 2

export interface FeaturedHeroItem {
  scenarioId: string
  title: string
  imageUrl: string
  path: string
  isNew: boolean
  /** 次に空席がある公演（日付・開始時刻・店舗名） */
  next: { date: string; startTime: string; storeName: string; seats: number }
}

/** 文字列から 32bit の数（日替わりの並びの種） */
function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** その日を含む週の月曜（JST、YYYY-MM-DD） */
export function weekStartJst(today: string): string {
  const wd = getJstWeekdayIndex(today) ?? 1
  return addJstDays(today, -((wd + 6) % 7))
}

/** 週と作品 id から決まる並び（同じ週は同じ順、月曜に変わる） */
export function weeklyOrder<T extends { id: string }>(items: readonly T[], today: string): T[] {
  const week = weekStartJst(today)
  return [...items]
    .map((item) => ({ item, key: hash(`${week}:${item.id}`) }))
    .sort((a, b) => a.key - b.key || a.item.id.localeCompare(b.item.id))
    .map(({ item }) => item)
}

/**
 * 大きな作品画像に使う公演を、選んだエリア（都道府県）で絞る（えいきち 2026-12-31「きりかえて」）。
 * エリアを選んでいないときはそのまま。絞った結果、出せる作品が無ければ画像の欄は出ない。
 */
export function featuredPerformancesForArea<T extends Pick<PublicPerformance, 'prefecture'>>(
  performances: readonly T[],
  area: string | null | undefined,
): T[] {
  return area ? performances.filter((p) => p.prefecture === area) : [...performances]
}

export function pickFeaturedHero(input: {
  scenarios: readonly PlatformScenario[]
  /** 予約を受け付けている公開の公演（isBookableNow を通したもの） */
  performances: readonly PublicPerformance[]
  /** 承認なしで出してよい組織の id */
  allowedOrganizationIds: ReadonlySet<string>
  today: string
  pathOf: (scenario: PlatformScenario) => string
  limit?: number
}): FeaturedHeroItem[] {
  const { scenarios, performances, allowedOrganizationIds, today, pathOf, limit = FEATURED_LIMIT } = input
  if (allowedOrganizationIds.size === 0) return []

  const nextByScenario = new Map<string, PublicPerformance>()
  for (const p of performances) {
    if (!allowedOrganizationIds.has(p.organization_id) || p.available_seats <= 0 || p.date < today) continue
    const prev = nextByScenario.get(p.scenario_id)
    if (!prev || p.date < prev.date || (p.date === prev.date && p.start_time < prev.start_time)) nextByScenario.set(p.scenario_id, p)
  }

  const candidates = scenarios.filter((s) =>
    !!s.key_visual_url
    && !isCampaignScenario(s.genres)
    && s.organizations.some((o) => allowedOrganizationIds.has(o.organization_id))
    && nextByScenario.has(s.id))

  const newOnes = candidates
    .map((s) => ({ s, date: newArrivalDateIfNew(s, today) }))
    .filter((x): x is { s: PlatformScenario; date: NonNullable<typeof x.date> } => x.date !== null)
    .sort((a, b) => compareNewArrivals({ date: a.date, title: a.s.title }, { date: b.date, title: b.s.title }))
    .slice(0, Math.min(FEATURED_NEW_LIMIT, limit))
    .map((x) => x.s)
  const newIds = new Set(newOnes.map((s) => s.id))
  const rest = weeklyOrder(candidates.filter((s) => !newIds.has(s.id)), today)

  return [...newOnes, ...rest].slice(0, limit).map((s) => {
    const p = nextByScenario.get(s.id)!
    return {
      scenarioId: s.id,
      title: s.title,
      imageUrl: s.key_visual_url!,
      path: pathOf(s),
      isNew: newIds.has(s.id),
      next: { date: p.date, startTime: p.start_time, storeName: p.store_short_name || p.store_name, seats: p.available_seats },
    }
  })
}

/** 大きな画像の幅の段（端末の幅に合わせてブラウザが選ぶ） */
export const SLIDE_WIDTHS = [480, 720, 960, 1280, 1920]

/**
 * Supabase Storage の公開画像を、指定の幅に縮めた画像の URL にする（画像変換 /render/image/）。
 * Storage 以外の URL はそのまま。読めなかったときは呼び出し側で原寸へ戻す。
 */
export function resizedImageUrl(url: string, width: number, quality = 75): string {
  if (!url.includes('/storage/v1/object/public/')) return url
  const base = url.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/')
  return `${base}${base.includes('?') ? '&' : '?'}width=${width}&quality=${quality}`
}

export function resizedSrcSet(url: string, widths: readonly number[] = SLIDE_WIDTHS): string | undefined {
  if (!url.includes('/storage/v1/object/public/')) return undefined
  return widths.map((w) => `${resizedImageUrl(url, w)} ${w}w`).join(', ')
}
