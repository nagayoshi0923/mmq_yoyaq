import { formatJstMonthDay } from '@/utils/jstDate'

/** 特集・お知らせの一覧（QW-20261116-001）。組織トップから来たときは ?org= でその組織の記事だけ */
export const BLOG_LIST_PATH = '/features'

export function blogListPath(organizationSlug?: string | null): string {
  return organizationSlug ? `${BLOG_LIST_PATH}?org=${encodeURIComponent(organizationSlug)}` : BLOG_LIST_PATH
}

/** 記事ページ: MMQ全体の記事は /features/<slug>、店舗の記事は /<org>/blog/<slug> */
export function blogArticlePath(post: { slug: string; organization_slug: string; is_platform?: boolean | null }): string {
  return post.is_platform
    ? `${BLOG_LIST_PATH}/${encodeURIComponent(post.slug)}`
    : `/${post.organization_slug}/blog/${encodeURIComponent(post.slug)}`
}

/** 「1月31日まで」（表示終了日時の日付・日本時間） */
export function displayUntilLabel(displayUntil: string | null | undefined): string | null {
  if (!displayUntil) return null
  const label = formatJstMonthDay(displayUntil)
  return label ? `${label}まで` : null
}
