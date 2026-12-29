/**
 * ブログ記事（特集・キャンペーン・お知らせ）の詳細ページ
 * @path /{orgSlug}/blog/:slug（店舗の記事）・/features/:slug（MMQ全体の記事）・/blog/:slug（旧）
 */
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Header } from '@/components/layout/Header'
import { Footer } from '@/components/layout/Footer'
import { Button } from '@/components/ui/button'
import {
  fetchPlatformArticle,
  fetchPublicBlogPosts,
  fetchPublishedBlogPost,
  incrementBlogViewCount,
  normalizeArticleSlug,
} from '@/lib/blogPublicFetch'
import { logger } from '@/utils/logger'
import { formatJstDateJa } from '@/utils/jstDate'
import { ArrowLeft, Calendar, Link2, Loader2 } from 'lucide-react'
import { MYPAGE_THEME as THEME } from '@/lib/theme'
import { BLOG_POST_TYPE_LABELS, type BlogPost, type PublicBlogPostSummary } from '@/types'
import { ArticleBody } from '@/components/blog/ArticleBody'
import { CoverImage, POST_TYPE_COLOR } from '@/components/blog/CoverImage'
import { usePageMeta } from '@/hooks/usePageMeta'
import { blogPageTitle, SITE_ORIGIN } from '@/lib/seo'
import { blogArticlePath, blogListPath, displayUntilLabel } from '@/pages/BlogList/paths'

interface BlogDetailPageProps {
  slug: string
  /** 例: `/queens-waltz/blog/my-post` のとき組織スラッグ。未指定は従来どおり `/blog/:slug` 相当。 */
  organizationSlug?: string | null
  /** `/features/:slug`（MMQ全体の記事） */
  platform?: boolean
}

/** 記事の下の「ほかの記事」（同じ置き場の新しい順に 3 件） */
function RelatedArticles({ post, organizationSlug, platform }: { post: BlogPost; organizationSlug: string | null; platform: boolean }) {
  const { data } = useQuery({
    queryKey: ['public-blog-posts', platform ? '__platform__' : organizationSlug ?? '__none__', '__all__'],
    queryFn: () => fetchPublicBlogPosts({ organizationSlug: platform ? null : organizationSlug }),
    enabled: platform || !!organizationSlug,
    staleTime: 5 * 60_000,
  })
  const items: PublicBlogPostSummary[] = (data ?? []).filter((p) => p.id !== post.id).slice(0, 3)
  if (items.length === 0) return null
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">ほかの特集</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {items.map((p) => (
          <Link key={p.id} to={blogArticlePath(p)} className="group block border border-border bg-white">
            <CoverImage src={p.cover_image_url} width={480} fallbackColor={POST_TYPE_COLOR[p.post_type] ?? POST_TYPE_COLOR.news} className="aspect-[16/9] w-full" />
            <div className="space-y-1 p-2.5">
              <p className="line-clamp-2 text-sm font-bold group-hover:underline">{p.title}</p>
              {displayUntilLabel(p.display_until) && <p className="text-xs text-muted-foreground">{displayUntilLabel(p.display_until)}</p>}
            </div>
          </Link>
        ))}
      </div>
    </section>
  )
}

function ShareButtons({ title, path }: { title: string; path: string }) {
  const url = `${SITE_ORIGIN}${path}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success('記事のリンクをコピーしました')
    } catch {
      toast.error('コピーできませんでした')
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-bold text-muted-foreground">この記事をシェア</span>
      <a
        href={`https://x.com/intent/post?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-full bg-black px-3 py-1 text-xs font-bold text-white"
      >
        Xでポスト
      </a>
      <button type="button" onClick={copy} className="inline-flex items-center gap-1 rounded-full border border-input bg-white px-3 py-1 text-xs font-bold">
        <Link2 className="h-3.5 w-3.5" />リンクをコピー
      </button>
    </div>
  )
}

export function BlogDetailPage({ slug, organizationSlug, platform = false }: BlogDetailPageProps) {
  const navigate = useNavigate()
  const [post, setPost] = useState<BlogPost | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  const canonicalPath = platform ? `/features/${slug}` : organizationSlug ? `/${organizationSlug}/blog/${slug}` : `/blog/${slug}`
  usePageMeta({
    title: post ? blogPageTitle(post.title) : '記事 | MMQ',
    description: post?.excerpt || post?.content?.slice(0, 120),
    canonicalPath,
    image: post?.cover_image_url,
    noindex: notFound,
  })

  useEffect(() => {
    fetchPost()
  }, [slug, organizationSlug, platform])

  const fetchPost = async () => {
    try {
      setLoading(true)
      setNotFound(false)

      const articleSlug = normalizeArticleSlug(slug)
      const data = platform
        ? await fetchPlatformArticle(articleSlug)
        : await fetchPublishedBlogPost({ articleSlug, organizationSlug })

      // 店舗の URL で MMQ全体の記事を開いたときは、MMQ全体の URL へ移す
      if (data && !platform && data.is_platform) {
        navigate(`/features/${encodeURIComponent(data.slug)}`, { replace: true })
        return
      }
      if (!data) {
        setNotFound(true)
        return
      }

      setPost(data)
      void incrementBlogViewCount(data.id, data.view_count || 0).catch(() => undefined)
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
        <Header widthClassName="max-w-3xl px-4" />
        <div className="flex items-center justify-center py-32">
          <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
        </div>
      </div>
    )
  }

  if (notFound || !post) {
    return (
      <div className="min-h-screen" style={{ backgroundColor: THEME.background }}>
        <Header widthClassName="max-w-3xl px-4" />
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

  const backPath = blogListPath(platform ? null : organizationSlug)
  const untilLabel = displayUntilLabel(post.display_until)

  return (
    <div className="min-h-screen" style={{ backgroundColor: THEME.background }}>
      <Header widthClassName="max-w-3xl px-4" />

      {/* カバー画像（作品の縦長の画像も切らずに出す） */}
      {post.cover_image_url && (
        <CoverImage
          src={post.cover_image_url}
          alt={post.title}
          width={1200}
          eager
          fallbackColor={POST_TYPE_COLOR[post.post_type] ?? POST_TYPE_COLOR.news}
          className="h-56 w-full sm:h-80 md:h-96"
        />
      )}

      <article className="max-w-3xl mx-auto px-4 py-6 md:py-10 space-y-6">
        <div className="space-y-3">
          <Link to={backPath} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
            <ArrowLeft className="h-4 w-4" />特集の一覧へ
          </Link>

          {/* 種類（特集・キャンペーンのとき）と期間 */}
          <div className="flex flex-wrap items-center gap-2">
            {post.post_type && post.post_type !== 'news' && (
              <span className="inline-block px-2 py-0.5 text-xs font-bold text-white" style={{ backgroundColor: POST_TYPE_COLOR[post.post_type] ?? POST_TYPE_COLOR.news }}>
                {BLOG_POST_TYPE_LABELS[post.post_type]}
              </span>
            )}
            {untilLabel && <span className="text-xs font-bold text-primary">掲載は{untilLabel}</span>}
          </div>

          <h1 className="text-2xl md:text-4xl font-bold text-gray-900">{post.title}</h1>
          {post.excerpt && <p className="text-muted-foreground">{post.excerpt}</p>}

          <div className="flex items-center gap-2 text-sm text-gray-500">
            <Calendar className="w-4 h-4" />
            <span>{formatDate(post.published_at || post.created_at)}</span>
          </div>
        </div>

        {/* 本文 */}
        <ArticleBody content={post.content} organizationId={platform ? null : post.organization_id} />

        <div className="border-t pt-5">
          <ShareButtons title={post.title} path={canonicalPath} />
        </div>

        <RelatedArticles post={post} organizationSlug={organizationSlug ?? null} platform={platform} />

        {/* 次の行動: MMQ全体の記事は作品探しへ、店舗の記事はその店舗の公演へ */}
        <div className="p-6 md:p-8 text-center" style={{ backgroundColor: THEME.primaryLight }}>
          <h2 className="text-xl font-bold mb-2" style={{ color: THEME.primary }}>
            {platform || !organizationSlug ? '遊びたい作品を探そう' : 'この店舗の公演を見る'}
          </h2>
          <p className="text-gray-600 mb-5 text-sm">
            {platform || !organizationSlug ? '全国の店舗の公演から、空いている日を探せます。' : '公演スケジュールから、空いている日を探せます。'}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            {platform || !organizationSlug ? (
              <Button size="lg" style={{ backgroundColor: THEME.primary }} onClick={() => navigate('/scenario')}>
                作品を探す
              </Button>
            ) : (
              <>
                <Button size="lg" style={{ backgroundColor: THEME.primary }} onClick={() => navigate(`/${organizationSlug}`)}>
                  公演スケジュールを見る
                </Button>
                <Button size="lg" variant="outline" onClick={() => navigate(`/${organizationSlug}/catalog`)}>
                  作品一覧を見る
                </Button>
              </>
            )}
          </div>
        </div>
      </article>

      <Footer />
    </div>
  )
}
