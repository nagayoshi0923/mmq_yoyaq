/**
 * ブログ記事詳細ページ
 * @path /blog/:slug または /{orgSlug}/blog/:slug
 */
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Header } from '@/components/layout/Header'
import { Footer } from '@/components/layout/Footer'
import { Button } from '@/components/ui/button'
import {
  fetchPublishedBlogPost,
  incrementBlogViewCount,
  normalizeArticleSlug,
} from '@/lib/blogPublicFetch'
import { logger } from '@/utils/logger'
import { formatJstDateJa } from '@/utils/jstDate'
import { Loader2 } from 'lucide-react'
import { MYPAGE_THEME as THEME } from '@/lib/theme'
import { BLOG_POST_TYPE_LABELS, type BlogPost } from '@/types'
import { ArticleBody } from '@/components/blog/ArticleBody'
import { FEATURE_TYPE_BG } from '@/components/blog/featureColors'
import { MMQ_RED, SERIF_HEADING } from '@/components/renewal/fonts'
import { usePageMeta } from '@/hooks/usePageMeta'
import { blogPageTitle } from '@/lib/seo'
import { blogListPath } from '@/pages/BlogList/paths'

interface BlogDetailPageProps {
  slug: string
  /** 例: `/queens-waltz/blog/my-post` のとき組織スラッグ。未指定は従来どおり `/blog/:slug` 相当。 */
  organizationSlug?: string | null
}

export function BlogDetailPage({ slug, organizationSlug }: BlogDetailPageProps) {
  const navigate = useNavigate()
  const [post, setPost] = useState<BlogPost | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  const canonicalPath = organizationSlug ? `/${organizationSlug}/blog/${slug}` : `/blog/${slug}`
  usePageMeta({
    title: post ? blogPageTitle(post.title) : '記事 | MMQ',
    description: post?.excerpt || post?.content?.slice(0, 120),
    canonicalPath,
    image: post?.cover_image_url,
    noindex: notFound,
  })

  useEffect(() => {
    fetchPost()
  }, [slug, organizationSlug])

  const fetchPost = async () => {
    try {
      setLoading(true)
      setNotFound(false)

      const data = await fetchPublishedBlogPost({
        articleSlug: normalizeArticleSlug(slug),
        organizationSlug,
      })

      if (!data) {
        setNotFound(true)
        return
      }

      setPost(data)
      await incrementBlogViewCount(data.id, data.view_count || 0)
    } catch (err) {
      logger.error('ブログ記事取得エラー:', err)
      setNotFound(true)
    } finally {
      setLoading(false)
    }
  }

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return ''
    return formatJstDateJa(dateStr)
  }

  if (loading) {
    return (
      <div className="min-h-screen" style={{ backgroundColor: THEME.background }}>
        <Header />
        <div className="flex items-center justify-center py-32">
          <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
        </div>
      </div>
    )
  }

  if (notFound || !post) {
    return (
      <div className="min-h-screen" style={{ backgroundColor: THEME.background }}>
        <Header />
        <div className="max-w-3xl mx-auto px-4 py-16 text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">記事が見つかりません</h1>
          <p className="text-gray-600 mb-8">
            お探しの記事は存在しないか、非公開になっています。
          </p>
          <Button onClick={() => navigate('/')}>
            トップページに戻る
          </Button>
        </div>
        <Footer />
      </div>
    )
  }

  const isFeature = !!post.post_type && post.post_type !== 'news'
  const typeBg = FEATURE_TYPE_BG[post.post_type ?? 'news'] ?? FEATURE_TYPE_BG.news
  const dateLabel = formatDate(post.published_at || post.created_at)

  return (
    <div className="min-h-screen bg-white">
      <Header />

      {/* 特集・キャンペーンは種類の色の帯に題名を重ねる（Figma 78:150・80:2）。お知らせは今までどおり */}
      {isFeature ? (
        <header className="relative overflow-hidden text-white" style={{ backgroundColor: typeBg }} data-testid="feature-hero">
          {post.cover_image_url && <img src={post.cover_image_url} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          {post.cover_image_url && <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/10" aria-hidden />}
          <div className="relative mx-auto max-w-3xl px-4 pb-6 pt-10 md:pt-16">
            <span className="inline-block bg-white px-2 py-0.5 text-xs font-bold" style={{ color: typeBg }}>
              {BLOG_POST_TYPE_LABELS[post.post_type!]}
            </span>
            <h1 className={`mt-2 text-3xl font-bold leading-snug md:text-4xl ${SERIF_HEADING}`}>{post.title}</h1>
            {post.excerpt && <p className="mt-2 text-sm leading-relaxed text-white/90 md:text-base">{post.excerpt}</p>}
            {dateLabel && <p className="mt-2 text-xs text-white/70">{dateLabel}</p>}
          </div>
        </header>
      ) : post.cover_image_url ? (
        <div className="h-64 w-full overflow-hidden bg-gray-200 md:h-96">
          <img src={post.cover_image_url} alt={post.title} className="h-full w-full object-cover" />
        </div>
      ) : null}

      <article className="mx-auto max-w-3xl px-4 py-5 md:py-8">
        <p className="mb-4 text-xs text-muted-foreground">
          <Link to={organizationSlug ? `/${organizationSlug}` : '/'} className="hover:underline">{organizationSlug ? 'トップ' : 'MMQ'}</Link>
          {' ＞ '}
          <Link to={blogListPath(organizationSlug)} className="hover:underline">特集</Link>
          {' ＞ '}{post.title}
        </p>

        {!isFeature && (
          <>
            <h1 className="mb-2 text-2xl font-bold md:text-3xl">{post.title}</h1>
            <p className="mb-6 text-sm text-muted-foreground">{dateLabel}</p>
          </>
        )}

        <ArticleBody content={post.content} organizationId={post.organization_id} />

        <div className="mt-10 space-y-3 border-t border-gray-200 pt-6">
          <Link to={blogListPath(organizationSlug)} className="flex h-[50px] w-full items-center justify-center border border-gray-300 bg-white text-base">
            ほかの特集・お知らせを見る
          </Link>
          <Link to={organizationSlug ? `/${organizationSlug}` : '/'} className="flex h-[52px] w-full items-center justify-center text-base font-bold text-white" style={{ backgroundColor: MMQ_RED }}>
            公演を探す
          </Link>
        </div>
      </article>

      <Footer />
    </div>
  )
}
