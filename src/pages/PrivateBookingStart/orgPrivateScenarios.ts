import { scenarioApi } from '@/lib/api'
import { isPrivateBookingPeriodOpen, isScenarioAcceptingPrivateBooking } from '@/lib/privateBookingAcceptance'
import { participationFeeRange, type ParticipationCost } from '@/pages/ScenarioDetailPage/utils/pricingUtils'
import type { PrivateScenario } from '@/components/private-booking/PrivateScenarioGrid'

export interface PrivateScenarioRow extends PrivateScenario {
  available_stores?: string[] | null
  booking_start_date?: string | null
  booking_end_date?: string | null
  participation_costs?: ParticipationCost[] | null
  is_recommended?: boolean | null
}

function todayJst(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
}

/**
 * 組織の貸切できる作品（貸切を始めるページ・組織トップの「貸切で遊ぶ」で共通）。
 * 日付はまだ決まっていないので、曜日・祝日で料金が変わる作品は幅で出す（平日の料金だけを出さない）。
 * 募集期間の外は closed（判定はトップ・作品ページの「貸切受付中」と同じ isPrivateBookingPeriodOpen）。
 */
export async function fetchOrgPrivateScenarios(organizationId: string): Promise<PrivateScenarioRow[]> {
  const rows = (await scenarioApi.getPublic(organizationId)) as unknown as PrivateScenarioRow[]
  const today = todayJst()
  return rows
    .filter((s) => isScenarioAcceptingPrivateBooking(s as Parameters<typeof isScenarioAcceptingPrivateBooking>[0]))
    .map((s) => {
      const range = s.participation_fee != null ? participationFeeRange(s.participation_fee, s.participation_costs ?? undefined) : null
      return { ...s, participation_fee: range?.min ?? s.participation_fee, participation_fee_max: range?.max ?? null, closed: !isPrivateBookingPeriodOpen(s, today) }
    })
}

/** 何も探していないときに出す人気の作品の数（新UI の FEATURED_WORK_COUNT と同じ） */
export const FEATURED_PRIVATE_COUNT = 8

/** 人気の作品: 受付中 → おすすめ（is_recommended）→ 名前順の先頭 N 件 */
export function featuredPrivateIds(rows: readonly PrivateScenarioRow[], limit = FEATURED_PRIVATE_COUNT): Set<string> {
  const sorted = [...rows].sort((a, b) =>
    Number(!!a.closed) - Number(!!b.closed)
    || Number(!!b.is_recommended) - Number(!!a.is_recommended)
    || a.title.localeCompare(b.title, 'ja'))
  return new Set(sorted.slice(0, limit).map((s) => s.id))
}

/** 並び順も人気の作品を先に */
export function sortForPicker(rows: readonly PrivateScenarioRow[], featured: ReadonlySet<string>): PrivateScenarioRow[] {
  return [...rows].sort((a, b) =>
    Number(!!a.closed) - Number(!!b.closed)
    || Number(featured.has(b.id)) - Number(featured.has(a.id))
    || a.title.localeCompare(b.title, 'ja'))
}
