/**
 * 特集・お知らせの一覧（キャンペーン／キャラ特集／カテゴリ特集／お知らせで切り替え）
 * @path /features（組織トップから来たときは /features?org={orgSlug}）
 * QW-20261116-001（見本: Figma「特集・キャンペーン」の 特集3 一覧）。
 */
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { Footer } from '@/components/layout/Footer'
import { usePageMeta } from '@/hooks/usePageMeta'
import { STATIC_PUBLIC_META } from '@/lib/seo'
import { fetchPublicBlogPosts } from '@/lib/blogPublicFetch'
import { getOptimizedImageUrl } from '@/utils/imageUtils'
import { formatJstDateJa } from '@/utils/jstDate'
import { BLOG_POST_TYPE_LABELS, BLOG_POST_TYPES, type BlogPostType, type PublicBlogPostSummary } from '@/types'
import { RenewalChip } from '@/components/renewal/RenewalChip'
import { FEATURE_TYPE_BG } from '@/components/blog/featureColors'
import { BLOG_LIST_PATH } from './paths'

function isPostType(v: string | null): v is BlogPostType {
  return !!v && (BLOG_POST_TYPES as string[]).includes(v)
}

/** 一覧の1件（種類の色の帯に、種類・題名・一言を重ねる。Figma 78:2） */
function PostCard({ post, showOrganization }: { post: PublicBlogPostSummary; showOrganization: boolean }) {
  const img = post.cover_image_url ? (getOptimizedImageUrl(post.cover_image_url, { width: 720, format: 'webp', quality: 75 }) || post.cover_image_url) : null
  const bg = FEATURE_TYPE_BG[post.post_type] ?? FEATURE_TYPE_BG.news
  return (
    <Link
      to={`/${post.organization_slug}/blog/${encodeURIComponent(post.slug)}`}
      className="relative flex min-h-[150px] flex-col justify-between overflow-hidden p-3.5 text-white"
      style={{ backgroundColor: bg }}
      data-testid="feature-list-item"
    >
      {img && <img src={img} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />}
      {img && <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" aria-hidden />}
      <span className="relative self-start bg-white px-2 py-0.5 text-xs font-bold" style={{ color: bg }}>
        {BLOG_POST_TYPE_LABELS[post.post_type] ?? 'お知らせ'}
      </span>
      <span className="relative mt-8 block">
        <span className="line-clamp-2 block text-xl font-bold">{post.title}</span>
        {post.excerpt && <span className="mt-0.5 line-clamp-2 block text-sm text-white/90">{post.excerpt}</span>}
        {(showOrganization || post.published_at) && (
          <span className="mt-1 block text-xs text-white/70">
            {post.published_at ? formatJstDateJa(post.published_at) : ''}
            {showOrganization ? `　${post.organization_name}` : ''}
          </span>
        )}
      </span>
    </Link>
  )
}

export function BlogList() {
  const [params, setParams] = useSearchParams()
  const org = params.get('org')
  const typeParam = params.get('type')
  const type = isPostType(typeParam) ? typeParam : null

  usePageMeta({
    title: STATIC_PUBLIC_META['feature-list'].title,
    description: STATIC_PUBLIC_META['feature-list'].description,
    canonicalPath: BLOG_LIST_PATH,
  })

  const { data, isLoading, isError } = useQuery({
    queryKey: ['public-blog-posts', org ?? '__all__', type ?? '__all__'],
    queryFn: () => fetchPublicBlogPosts({ organizationSlug: org, postType: type }),
    staleTime: 5 * 60_000,
    // 公開・非公開の切り替えをすぐ反映する（アプリ全体は refetchOnMount: false）
    refetchOnMount: 'always',
  })

  const setType = (t: BlogPostType | null) => {
    const next = new URLSearchParams(params)
    if (t) next.set('type', t)
    else next.delete('type')
    setParams(next, { replace: true })
  }

  const chips: Array<{ value: BlogPostType | null; label: string }> = [
    { value: null, label: 'すべて' },
    ...(['campaign', 'character_feature', 'category_feature', 'news'] as BlogPostType[]).map((v) => ({ value: v, label: BLOG_POST_TYPE_LABELS[v] })),
  ]

  return (
    <div className="booking-shell min-h-screen bg-white">
      <Header />
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-4 md:py-6">
        <p className="text-xs text-muted-foreground">
          <Link to={org ? `/${org}` : '/'} className="hover:underline">{org ? 'トップ' : 'MMQ'}</Link> ＞ 特集
        </p>
        <h1 className="text-2xl font-bold">キャンペーン・特集</h1>
        <div className="flex flex-wrap gap-2" role="group" aria-label="種類">
          {chips.map((c) => (
            <RenewalChip key={c.label} selected={c.value === type} onClick={() => setType(c.value)}>{c.label}</RenewalChip>
          ))}
        </div>

        {isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : isError ? (
          <p className="py-10 text-center text-sm text-muted-foreground">記事を読み込めませんでした。時間をおいて開き直してください。</p>
        ) : !data || data.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">いま公開中の記事はありません。</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {data.map((post) => <PostCard key={post.id} post={post} showOrganization={!org} />)}
          </div>
        )}
      </main>
      <Footer />
    </div>
  )
}
