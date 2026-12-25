/**
 * キャンペーンの作品（2026-12-26 えいきち「キャンペーンというカテゴリにして」「その欄を設けよう」）。
 *
 * 作品のカテゴリ（ジャンル。管理画面の作品編集「カテゴリ」= organization_scenarios.override_genre、無ければマスタの genre）に
 * 「キャンペーン」が入っている作品のこと。参加費（無料かどうか）では見分けない。
 * - 新作一覧・カタログの「新作」には入れない（キャンペーン用に登録し直した作品で新作の欄が埋まるため）。
 * - トップに新作とは別の「キャンペーン」欄を設けて並べる。予約・公演はほかの作品と同じ。
 */
export const CAMPAIGN_GENRE = 'キャンペーン'

/** カテゴリに「キャンペーン」が入っているか */
export function isCampaignScenario(genres: readonly string[] | null | undefined): boolean {
  return !!genres?.includes(CAMPAIGN_GENRE)
}

/**
 * キャンペーン欄の並び: 次に予約できる公演の早い順 → 公演が無いものは後ろ（題名順）。
 */
export function pickCampaignScenarios<T extends { title: string; genres: readonly string[]; next_date: string | null }>(
  items: readonly T[], limit = 12,
): T[] {
  return items
    .filter((it) => isCampaignScenario(it.genres))
    .sort((a, b) => {
      if (a.next_date && b.next_date) return a.next_date.localeCompare(b.next_date) || a.title.localeCompare(b.title, 'ja')
      if (a.next_date) return -1
      if (b.next_date) return 1
      return a.title.localeCompare(b.title, 'ja')
    })
    .slice(0, limit)
}
