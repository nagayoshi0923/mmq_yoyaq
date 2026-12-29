/**
 * トップの「特集」の段（作品の「キャンペーン」欄のすぐ下）。QW-20261116-001。
 * 管理画面のブログで「TOPのバナーに出す」にした公開中・期間内の記事を、並び順で出す。
 * MMQトップは運営が書いたMMQ全体の記事だけ（2026-12-29 社長決定）、組織トップはその組織の記事だけ。1件も無ければ段ごと出さない。
 */
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { fetchFeatureBanners } from '@/lib/blogPublicFetch'
import { BLOG_POST_TYPE_LABELS, type PublicBlogPostSummary } from '@/types'
import { TopSection } from '@/components/public-top/TopSection'
import { CoverImage, POST_TYPE_COLOR } from '@/components/blog/CoverImage'
import { blogArticlePath, blogListPath, displayUntilLabel } from '@/pages/BlogList/paths'

/** 横長のカード: 上に画像（作品の縦長の画像も切らずに見せる）、下に題名・ひとこと・期間 */
function BannerCard({ post }: { post: PublicBlogPostSummary }) {
  const color = POST_TYPE_COLOR[post.post_type] ?? POST_TYPE_COLOR.news
  const until = displayUntilLabel(post.display_until)
  return (
    <Link to={blogArticlePath(post)} className="group flex h-full w-[272px] flex-col overflow-hidden border border-border bg-white sm:w-[340px]">
      <div className="relative">
        <CoverImage src={post.cover_image_url} width={680} fallbackColor={color} className="aspect-[16/9] w-full" />
        <span className="absolute left-2 top-2 bg-white px-2 py-0.5 text-xs font-bold" style={{ color }}>
          {BLOG_POST_TYPE_LABELS[post.post_type] ?? '特集'}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="line-clamp-2 text-sm font-bold group-hover:underline sm:text-base">{post.title}</p>
        {post.excerpt && <p className="line-clamp-2 text-xs text-muted-foreground">{post.excerpt}</p>}
        {until && <p className="mt-auto pt-1 text-xs font-bold text-primary">{until}</p>}
      </div>
    </Link>
  )
}

export function FeatureBannerSection({ organizationSlug }: { organizationSlug?: string | null }) {
  const { data } = useQuery({
    queryKey: ['feature-banners', organizationSlug ?? '__platform__'],
    queryFn: () => fetchFeatureBanners(organizationSlug),
    staleTime: 5 * 60_000,
    // 管理画面でバナーを出し入れしたらトップに戻ったときに反映する（アプリ全体は refetchOnMount: false）
    refetchOnMount: 'always',
  })
  if (!data || data.length === 0) return null
  return (
    <TopSection
      id="features"
      title="特集"
      aside={<Link to={blogListPath(organizationSlug)} className="font-medium text-booking-primary hover:underline">すべて見る ›</Link>}
    >
      <ul className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 scroll-row" aria-label="特集">
        {data.map((post) => (
          <li key={post.id} className="flex shrink-0 snap-start">
            <BannerCard post={post} />
          </li>
        ))}
      </ul>
    </TopSection>
  )
}
