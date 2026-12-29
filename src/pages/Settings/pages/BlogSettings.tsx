/**
 * ブログ・お知らせ管理設定
 * @path /settings (blog タブ)
 */
import { useState, useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { BLOG_POST_SELECT_COLUMNS } from '@/lib/blogPublicFetch'
import { settingsPageReadApi } from '@/lib/api/settingsPageReadApi'
import { blogPostApi } from '@/lib/api/noticeBlogApi'
import { getCurrentOrganization, getCurrentOrganizationId } from '@/lib/organization'
import { logger } from '@/utils/logger'
import { toast } from 'sonner'
import {
  Plus,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  Calendar,
  FileText,
  Loader2,
  ExternalLink,
  Upload,
  X,
} from 'lucide-react'
import { uploadBlogCoverImage, deleteBlogCoverImage, validateImageFile } from '@/lib/uploadImage'
import { BLOG_POST_TYPE_LABELS, BLOG_POST_TYPES, type BlogPost, type BlogPostType } from '@/types'
import { BlogPartPicker, type BlogPartKind } from './BlogPartPicker'
import { buildAiArticlePrompt, insertLineAt, splitTitleLines } from '@/lib/blogArticle'
import { fetchFeatureScenarios } from '@/lib/blogPublicFetch'
import { ArticleBody } from '@/components/blog/ArticleBody'
import { toJstYmd } from '@/utils/jstDate'
import { PageHeader } from '@/components/layout/PageHeader'
import { SectionTitle } from '@/components/settings/SectionTitle'
import { formatJstDateJa } from '@/utils/jstDate'
import { ConfirmDialog } from '@/components/patterns/modal'
import { getErrorCode } from '@/lib/errorFields'
import { useAuth } from '@/contexts/AuthContext'
import { checkIsLicenseAdmin } from '@/hooks/useOrganization'

/** 自前アップロード（blog-covers）の公開URLからストレージパスを復元 */
function storagePathFromBlogCoverPublicUrl(url: string): string | null {
  if (!url || typeof url !== 'string') return null
  const marker = '/blog-covers/'
  const i = url.indexOf(marker)
  if (i === -1) return null
  const path = url.slice(i + marker.length).split('?')[0]
  return path || null
}

/** 公開側（トップのバナー・特集一覧・記事内の作品）のキャッシュ */
const PUBLIC_BLOG_QUERY_KEYS = ['feature-banners', 'public-blog-posts', 'feature-article-scenarios']

export function BlogSettings() {
  const queryClient = useQueryClient()
  const refreshAfterChange = () => {
    fetchPosts()
    void queryClient.invalidateQueries({
      predicate: (query) => PUBLIC_BLOG_QUERY_KEYS.includes(String(query.queryKey[0])),
    })
  }
  const [posts, setPosts] = useState<BlogPost[]>([])
  const [loading, setLoading] = useState(true)
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [organizationSlug, setOrganizationSlug] = useState<string | null>(null)
  const [isUploadingCover, setIsUploadingCover] = useState(false)
  const coverFileInputRef = useRef<HTMLInputElement>(null)
  const [deleteTarget, setDeleteTarget] = useState<BlogPost | null>(null)
  const [organizationId, setOrganizationId] = useState<string | null>(null)
  const [pickerKind, setPickerKind] = useState<BlogPartKind | null>(null)
  const contentRef = useRef<HTMLTextAreaElement>(null)
  /** 本文で最後にカーソルがあった位置（プレビューから戻ったり部品選びを開いたあとも、そこへ入れる）。未操作なら末尾 */
  const lastCursorRef = useRef<{ start: number; end: number } | null>(null)
  const [bodyTab, setBodyTab] = useState<'write' | 'preview'>('write')
  const [copyingPrompt, setCopyingPrompt] = useState(false)
  const [organizationName, setOrganizationName] = useState('')
  const { user } = useAuth()
  /** 運営（MMQ全体の記事を書ける） */
  const isLicenseAdmin = checkIsLicenseAdmin(user?.role, organizationId)

  // フォーム状態
  const [formData, setFormData] = useState({
    title: '',
    slug: '',
    excerpt: '',
    content: '',
    cover_image_url: '',
    is_published: false,
    post_type: 'news' as BlogPostType,
    show_in_top_banner: false,
    banner_order: 0,
    display_until: '',
    is_platform: false,
  })

  useEffect(() => {
    fetchPosts()
  }, [])

  useEffect(() => {
    void (async () => {
      try {
        const org = await getCurrentOrganization()
        setOrganizationSlug(org?.slug ?? null)
        setOrganizationId(org?.id ?? null)
        setOrganizationName(org?.name ?? '')
      } catch {
        setOrganizationSlug(null)
      }
    })()
  }, [])

  const publicBlogPostHref = (postSlug: string, isPlatform?: boolean) => {
    const encoded = encodeURIComponent(postSlug)
    if (isPlatform) return `/features/${encoded}`
    return organizationSlug ? `/${organizationSlug}/blog/${encoded}` : `/blog/${encoded}`
  }

  const fetchPosts = async () => {
    try {
      setLoading(true)
      const orgId = await getCurrentOrganizationId()
      if (!orgId) return

      const { data, error } = await settingsPageReadApi.listBlogPosts(orgId)

      if (error) throw error
      setPosts(data || [])
    } catch (err) {
      logger.error('ブログ記事取得エラー:', err)
      toast.error('記事の取得に失敗しました')
    } finally {
      setLoading(false)
    }
  }

  const openNewDialog = () => {
    setEditingPost(null)
    setFormData({
      title: '',
      slug: '',
      excerpt: '',
      content: '',
      cover_image_url: '',
      is_published: false,
      post_type: 'category_feature',
      show_in_top_banner: false,
      banner_order: 0,
      display_until: '',
      is_platform: false,
    })
    lastCursorRef.current = null
    setIsDialogOpen(true)
  }

  const openEditDialog = (post: BlogPost) => {
    setEditingPost(post)
    setFormData({
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt || '',
      content: post.content,
      cover_image_url: post.cover_image_url || '',
      is_published: post.is_published,
      post_type: post.post_type ?? 'news',
      show_in_top_banner: post.show_in_top_banner ?? false,
      banner_order: post.banner_order ?? 0,
      display_until: post.display_until ? toJstYmd(post.display_until) : '',
      is_platform: post.is_platform ?? false,
    })
    lastCursorRef.current = null
    setIsDialogOpen(true)
  }

  const generateSlug = (title: string) => {
    const timestamp = Date.now().toString(36)
    const sanitized = title
      .toLowerCase()
      .replace(/[^a-z0-9぀-ゟ゠-ヿ一-龯]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30)
    return `${sanitized || 'post'}-${timestamp}`
  }

  const handleCoverFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    const check = validateImageFile(file, 5)
    if (!check.valid) {
      toast.error(check.error || '画像を選べませんでした')
      return
    }

    try {
      setIsUploadingCover(true)
      const orgId = await getCurrentOrganizationId()
      if (!orgId) {
        toast.error('組織情報を取得できません')
        return
      }

      const previousUrl = formData.cover_image_url.trim()
      const previousPath = previousUrl ? storagePathFromBlogCoverPublicUrl(previousUrl) : null

      const result = await uploadBlogCoverImage(file, orgId)
      if (!result) {
        toast.error('画像のアップロードに失敗しました')
        return
      }

      if (previousPath) {
        void deleteBlogCoverImage(previousPath).catch(() => {
          /* 旧ファイル削除失敗は無視（一覧は新URLで表示） */
        })
      }

      setFormData((prev) => ({ ...prev, cover_image_url: result.url }))
      toast.success('カバー画像をアップロードしました')
    } catch (err) {
      logger.error('カバー画像アップロード:', err)
      toast.error('画像のアップロードに失敗しました')
    } finally {
      setIsUploadingCover(false)
    }
  }

  const clearCoverImage = () => {
    setFormData((prev) => ({ ...prev, cover_image_url: '' }))
  }

  const handleTitleChange = (title: string) => {
    setFormData(prev => ({
      ...prev,
      title,
      slug: editingPost ? prev.slug : generateSlug(title)
    }))
  }

  /** 本文のカーソル位置に部品（作品カード・タグの一覧・キャラ・画像・見出し）を 1 行で入れる */
  const insertIntoContent = (line: string) => {
    const pos = lastCursorRef.current?.start ?? formData.content.length
    const { content, cursor } = insertLineAt(formData.content, pos, line)
    lastCursorRef.current = { start: cursor, end: cursor }
    setFormData((prev) => ({ ...prev, content }))
    requestAnimationFrame(() => {
      if (!contentRef.current) return
      contentRef.current.focus()
      contentRef.current.setSelectionRange(cursor, cursor)
    })
  }

  /** 選んだ文字を前後の記号で囲む（太字・リンク） */
  const wrapSelection = (before: string, after: string, placeholder: string) => {
    const start = lastCursorRef.current?.start ?? formData.content.length
    const end = lastCursorRef.current?.end ?? start
    const selected = formData.content.slice(start, end) || placeholder
    const content = formData.content.slice(0, start) + before + selected + after + formData.content.slice(end)
    setFormData((prev) => ({ ...prev, content }))
    requestAnimationFrame(() => {
      if (!contentRef.current) return
      contentRef.current.focus()
      contentRef.current.setSelectionRange(start + before.length, start + before.length + selected.length)
    })
  }

  /** 自分の AI（ChatGPT・Claude など）に貼る頼み方を、作品の一覧つきでコピーする */
  const copyAiPrompt = async () => {
    if (!organizationId || !organizationSlug) return
    setCopyingPrompt(true)
    try {
      // MMQ全体の記事は全店舗の作品から（同じ作品は 1 つ）
      const all = await fetchFeatureScenarios({ organizationId: formData.is_platform ? null : organizationId })
      const seen = new Set<string>()
      const scenarios = formData.is_platform ? all.filter((s) => (seen.has(s.scenario_master_id) ? false : (seen.add(s.scenario_master_id), true))) : all
      const categories = [...new Set(scenarios.flatMap((s) => s.genre ?? []))].sort((a, b) => a.localeCompare(b, 'ja'))
      const text = buildAiArticlePrompt({
        organizationName: formData.is_platform ? 'MMQ全体・全店舗' : organizationName || organizationSlug,
        kindLabel: BLOG_POST_TYPE_LABELS[formData.post_type],
        scenarios: scenarios.map((s) => ({
          title: s.title,
          url: `https://mmq.game/${s.organization_slug}/scenario/${encodeURIComponent(s.slug || s.scenario_master_id)}`,
          genre: s.genre,
          synopsis: s.synopsis,
        })),
        categories,
      })
      await navigator.clipboard.writeText(text)
      toast.success('AIへの頼み方をコピーしました。ChatGPT や Claude に貼って、テーマを書き足してください')
    } catch (err) {
      logger.error('AIへの頼み方のコピーに失敗:', err)
      toast.error('コピーできませんでした')
    } finally {
      setCopyingPrompt(false)
    }
  }

  /** AI が書いた「タイトル：」「要約：」の行を、タイトル・抜粋の欄へ移す（欄が空のときだけ埋める） */
  const pickTitleFromContent = () => {
    setFormData((prev) => {
      const picked = splitTitleLines(prev.content)
      if (!picked) return prev
      lastCursorRef.current = null
      const title = prev.title || picked.title
      return { ...prev, title, slug: prev.slug || (editingPost ? prev.slug : generateSlug(title)), excerpt: prev.excerpt || picked.excerpt, content: picked.content }
    })
  }

  const handleSave = async () => {
    if (!formData.title.trim()) {
      toast.error('タイトルを入力してください')
      return
    }
    if (!formData.content.trim()) {
      toast.error('本文を入力してください')
      return
    }

    try {
      setIsSaving(true)
      const orgId = await getCurrentOrganizationId()
      if (!orgId) {
        toast.error('組織情報を取得できません')
        return
      }

      const postData = {
        organization_id: orgId,
        title: formData.title.trim(),
        slug: formData.slug || generateSlug(formData.title),
        excerpt: formData.excerpt.trim() || null,
        content: formData.content.trim(),
        cover_image_url: formData.cover_image_url.trim() || null,
        is_published: formData.is_published,
        published_at: formData.is_published
          ? (editingPost?.is_published && editingPost.published_at ? editingPost.published_at : new Date().toISOString())
          : null,
        post_type: formData.post_type,
        show_in_top_banner: formData.show_in_top_banner,
        // 運営以外は送らない（データベース側でも運営以外は付けられない）
        ...(isLicenseAdmin ? { is_platform: formData.is_platform } : {}),
        banner_order: Number.isFinite(formData.banner_order) ? formData.banner_order : 0,
        // 表示終了日はその日の終わり（日本時間）まで出す
        display_until: formData.display_until ? `${formData.display_until}T23:59:59+09:00` : null,
      }

      if (editingPost) {
        const { error } = await blogPostApi.updateById(editingPost.id, postData)

        if (error) throw error
        toast.success('記事を更新しました')
      } else {
        const { error } = await blogPostApi.insert(postData)

        if (error) throw error
        toast.success('記事を作成しました')
      }

      setIsDialogOpen(false)
      refreshAfterChange()
    } catch (err) {
      logger.error('記事保存エラー:', err)
      if (getErrorCode(err) === '23505') {
        toast.error('同じスラッグの記事が既に存在します')
      } else {
        toast.error('記事の保存に失敗しました')
      }
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = (post: BlogPost) => {
    setDeleteTarget(post)
  }

  const runDelete = async () => {
    if (!deleteTarget) return
    try {
      const { error } = await blogPostApi.deleteById(deleteTarget.id)

      if (error) throw error
      toast.success('記事を削除しました')
      refreshAfterChange()
    } catch (err) {
      logger.error('記事削除エラー:', err)
      toast.error('記事の削除に失敗しました')
    }
  }

  const togglePublish = async (post: BlogPost) => {
    try {
      const newStatus = !post.is_published
      const { error } = await blogPostApi.updateById(post.id, {
          is_published: newStatus,
          published_at: newStatus ? new Date().toISOString() : null
        })

      if (error) throw error
      toast.success(newStatus ? '公開しました' : '非公開にしました')
      refreshAfterChange()
    } catch (err) {
      logger.error('公開状態更新エラー:', err)
      toast.error('更新に失敗しました')
    }
  }

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '-'
    return formatJstDateJa(dateStr)
  }

  return (
    <div className="space-y-6 max-w-4xl pb-12">
      <PageHeader title="ブログ・特集・お知らせ" description="特集記事・キャンペーン・お知らせを書いて公開します。「トップの「特集」に出す」にした記事は、トップの「特集」の段に並びます。" />

      <section className="bg-white rounded-xl border p-6">
        <div className="flex items-start justify-between mb-2">
          <SectionTitle
            icon={FileText}
            label="記事一覧"
            description="公開・非公開の記事を管理します。公開した記事は予約サイトのお知らせページに表示されます。"
          />
          <Button onClick={openNewDialog}>
            <Plus className="w-4 h-4 mr-2" />
            新規作成
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
          </div>
        ) : posts.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>まだ記事がありません</p>
            <Button variant="outline" className="mt-4" onClick={openNewDialog}>
              最初の記事を作成
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {posts.map(post => (
              <div
                key={post.id}
                className="flex items-center justify-between p-4 border rounded-lg hover:bg-gray-50 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-medium truncate">{post.title}</h3>
                    <Badge variant={post.is_published ? 'default' : 'secondary'}>
                      {post.is_published ? '公開中' : '下書き'}
                    </Badge>
                    <Badge variant="outline">{BLOG_POST_TYPE_LABELS[post.post_type ?? 'news']}</Badge>
                    {post.is_platform && <Badge variant="outline">MMQ全体</Badge>}
                    {post.show_in_top_banner && <Badge variant="outline">TOPバナー</Badge>}
                  </div>
                  <div className="flex items-center gap-4 text-sm text-gray-500">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {formatDate(post.published_at || post.created_at)}
                    </span>
                    {post.excerpt && (
                      <span className="truncate max-w-[200px]">{post.excerpt}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 ml-4 shrink-0">
                  {post.is_published ? (
                    <Button variant="ghost" size="sm" asChild title="公開ページを新しいタブで開く">
                      <a
                        href={publicBlogPostHref(post.slug, post.is_platform)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => togglePublish(post)}
                    title={post.is_published ? '非公開にする' : '公開する'}
                  >
                    {post.is_published ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => openEditDialog(post)}
                  >
                    <Edit2 className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(post)}
                    className="text-red-600 hover:text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 編集ダイアログ */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent fixedSize="form" className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingPost ? '記事を編集' : '新しい記事を作成'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div>
              <label className="block text-sm font-medium mb-1">
                タイトル <span className="text-red-500">*</span>
              </label>
              <Input
                value={formData.title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="記事のタイトル"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">記事の種類</label>
              <div className="flex flex-wrap gap-2">
                {BLOG_POST_TYPES.map((t) => (
                  <Button
                    key={t}
                    type="button"
                    size="sm"
                    variant={formData.post_type === t ? 'default' : 'outline'}
                    onClick={() => setFormData((prev) => ({ ...prev, post_type: t }))}
                  >
                    {BLOG_POST_TYPE_LABELS[t]}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                スラッグ（URL）
              </label>
              <Input
                value={formData.slug}
                onChange={(e) => setFormData(prev => ({ ...prev, slug: e.target.value }))}
                placeholder="url-slug"
                className="font-mono text-sm"
              />
              <p className="text-xs text-gray-500 mt-1">
                URLに使用されます（例:{' '}
                {organizationSlug
                  ? `/${organizationSlug}/blog/${formData.slug || 'slug'}`
                  : `/blog/${formData.slug || 'slug'}`}
                ）
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                抜粋（一覧表示用）
              </label>
              <Textarea
                value={formData.excerpt}
                onChange={(e) => setFormData(prev => ({ ...prev, excerpt: e.target.value }))}
                placeholder="記事の概要を入力..."
                rows={2}
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                本文 <span className="text-red-500">*</span>
              </label>
              <div className="mb-2 rounded-md bg-muted/60 p-2.5 text-xs text-muted-foreground">
                <p>
                  自分の AI（ChatGPT・Claude など）に書いてもらうときは、
                  <button type="button" className="mx-0.5 font-bold text-primary underline disabled:opacity-50" disabled={copyingPrompt || !organizationId} onClick={copyAiPrompt}>
                    {copyingPrompt ? 'コピー中…' : 'AIへの頼み方をコピー'}
                  </button>
                  して AI に貼り、テーマを書き足してください。返ってきた文章をそのまま下に貼れば、作品の URL の行は作品カードになります。
                </p>
              </div>
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <div className="mr-1 inline-flex rounded-md border p-0.5" role="tablist">
                  <button type="button" role="tab" aria-selected={bodyTab === 'write'} className={`rounded-sm px-2.5 py-1 text-xs font-bold ${bodyTab === 'write' ? 'bg-primary text-white' : 'text-muted-foreground'}`} onClick={() => setBodyTab('write')}>書く</button>
                  <button type="button" role="tab" aria-selected={bodyTab === 'preview'} className={`rounded-sm px-2.5 py-1 text-xs font-bold ${bodyTab === 'preview' ? 'bg-primary text-white' : 'text-muted-foreground'}`} onClick={() => { pickTitleFromContent(); setBodyTab('preview') }}>プレビュー</button>
                </div>
                {bodyTab === 'write' && (
                  <>
                    <Button type="button" variant="outline" size="sm" onClick={() => insertIntoContent('## 見出し')}>見出し</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => wrapSelection('**', '**', '太字')}>太字</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => wrapSelection('[', '](https://)', 'リンクの文字')}>リンク</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setPickerKind('image')}>画像</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setPickerKind('work')}>作品カード</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setPickerKind('tag')}>カテゴリの作品一覧</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setPickerKind('character')}>キャラ紹介</Button>
                  </>
                )}
              </div>
              {bodyTab === 'write' ? (
                <Textarea
                  ref={contentRef}
                  value={formData.content}
                  onChange={(e) => setFormData(prev => ({ ...prev, content: e.target.value }))}
                  onSelect={(e) => { lastCursorRef.current = { start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd } }}
                  // AI の文章を貼ったら「タイトル：」「要約：」の行を上の欄へ移す
                  onPaste={() => setTimeout(pickTitleFromContent, 0)}
                  placeholder={'## 見出し\n本文を書きます。**太字** や [リンク](https://mmq.game) も使えます。\n\nhttps://mmq.game/queens-waltz/scenario/作品のURL名\n（作品ページの URL だけの行は作品カードになります）'}
                  rows={16}
                  className="font-mono text-sm"
                />
              ) : (
                <div className="min-h-[300px] rounded-md border bg-white p-4">
                  {formData.title && <h1 className="mb-3 text-xl font-bold">{formData.title}</h1>}
                  {organizationId && formData.content.trim()
                    ? <ArticleBody content={formData.content} organizationId={formData.is_platform ? null : organizationId} />
                    : <p className="text-sm text-muted-foreground">本文がまだありません</p>}
                </div>
              )}
              <p className="text-xs text-muted-foreground mt-1">
                ふつうの Markdown で書けます（## 見出し、- 箇条書き、**太字**、[文字](URL)、![説明](画像URL)）。作品ページの URL だけの行は作品カード、https://mmq.game/scenario?genre=カテゴリ名 の行はそのカテゴリの作品一覧になります（次の公演と空席はいつも最新）。
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">カバー画像</label>
              <p className="text-xs text-gray-500 mb-2">
                画像ファイルをアップロードするか、外部URLを直接入力できます
              </p>
              <input
                ref={coverFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                className="hidden"
                onChange={handleCoverFileSelected}
              />
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isUploadingCover || isSaving}
                  onClick={() => coverFileInputRef.current?.click()}
                >
                  {isUploadingCover ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4 mr-2" />
                  )}
                  画像をアップロード
                </Button>
                {formData.cover_image_url.trim() ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-red-600"
                    disabled={isUploadingCover || isSaving}
                    onClick={clearCoverImage}
                  >
                    <X className="w-4 h-4 mr-1" />
                    画像をクリア
                  </Button>
                ) : null}
              </div>
              {formData.cover_image_url.trim() ? (
                <div className="mb-2 rounded-md border border-gray-200 overflow-hidden bg-gray-50 max-h-40 w-full max-w-md">
                  <img
                    src={formData.cover_image_url.trim()}
                    alt="カバープレビュー"
                    className="w-full h-full max-h-40 object-contain"
                  />
                </div>
              ) : null}
              <label className="block text-xs font-medium text-gray-600 mb-1">または画像URL</label>
              <Input
                value={formData.cover_image_url}
                onChange={(e) => setFormData((prev) => ({ ...prev, cover_image_url: e.target.value }))}
                placeholder="https://..."
                disabled={isUploadingCover}
              />
            </div>

            <div className="space-y-3 rounded-md border p-3">
              {isLicenseAdmin && (
                <div className="flex items-center justify-between border-b pb-3">
                  <div>
                    <label className="text-sm font-medium">MMQ全体の記事にする（運営だけ）</label>
                    <p className="text-xs text-muted-foreground">MMQトップと MMQ の特集一覧に出ます。全店舗の作品カードを載せられます。オフにすると自社の記事として自社トップに出ます。</p>
                  </div>
                  <Switch
                    checked={formData.is_platform}
                    onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, is_platform: checked }))}
                  />
                </div>
              )}
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-sm font-medium">トップの「特集」に出す</label>
                  <p className="text-xs text-muted-foreground">
                    {formData.is_platform ? 'MMQトップの「特集」に、カバー画像つきで並びます。' : '自社トップの「特集」に、カバー画像つきで並びます（MMQトップに出せるのは運営の記事だけです）。'}
                  </p>
                </div>
                <Switch
                  checked={formData.show_in_top_banner}
                  onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, show_in_top_banner: checked }))}
                />
              </div>
              {formData.show_in_top_banner && (
                <div>
                  <label className="block text-xs font-medium mb-1">特集の段での並び順（小さい数ほど先）</label>
                  <Input
                    type="number"
                    value={formData.banner_order}
                    onChange={(e) => setFormData((prev) => ({ ...prev, banner_order: Number(e.target.value) || 0 }))}
                    className="w-32"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium mb-1">表示を終える日（空欄ならずっと）</label>
                <Input
                  type="date"
                  value={formData.display_until}
                  onChange={(e) => setFormData((prev) => ({ ...prev, display_until: e.target.value }))}
                  className="w-48"
                />
                <p className="text-xs text-muted-foreground mt-1">この日を過ぎると、バナーと特集の一覧から外れます（記事のページは開けます）。</p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <label className="text-sm font-medium">
                公開する
              </label>
              <Switch
                checked={formData.is_published}
                onCheckedChange={(checked) => setFormData(prev => ({ ...prev, is_published: checked }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
              キャンセル
            </Button>
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  保存中...
                </>
              ) : (
                editingPost ? '更新' : '作成'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BlogPartPicker
        kind={pickerKind}
        organizationId={organizationId}
        platform={formData.is_platform}
        onClose={() => setPickerKind(null)}
        onInsert={insertIntoContent}
      />

      {/* 削除確認ダイアログ */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}
        title={`「${deleteTarget?.title ?? ''}」を削除しますか？`}
        confirmLabel="削除する"
        variant="destructive"
        onConfirm={runDelete}
      />
    </div>
  )
}
