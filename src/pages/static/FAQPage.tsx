/**
 * よくある質問（FAQ）ページ
 * @path /faq または /:slug/faq
 */
import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { MYPAGE_THEME as THEME } from '@/lib/theme'
import { HelpCircle, ChevronRight, ChevronDown, Search, Building2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { publicPageReadApi } from '@/lib/api/publicPageReadApi'
import { logger } from '@/utils/logger'
import type { FAQItem } from '@/types'
import { COMMON_FAQ_DATA, replaceDuplicatedCancellationPolicy } from '@/lib/commonFaq'
import { CancellationPolicyLink } from '@/components/patterns/cancellation/CancellationPolicyView'
import { usePageMeta } from '@/hooks/usePageMeta'
import { JsonLd } from '@/components/seo/JsonLd'
import { STATIC_PUBLIC_META, buildFaqJsonLd } from '@/lib/seo'

interface FAQPageProps {
  organizationSlug?: string
}

export { COMMON_FAQ_DATA }

export function FAQPage({ organizationSlug: propSlug }: FAQPageProps = {}) {
  const { slug: paramSlug } = useParams<{ slug?: string }>()
  const slug = propSlug || paramSlug
  const [searchTerm, setSearchTerm] = useState('')
  const [openItems, setOpenItems] = useState<Set<number>>(new Set())
  const [organizationFAQ, setOrganizationFAQ] = useState<FAQItem[]>([])
  const [commonFAQ, setCommonFAQ] = useState<FAQItem[]>(COMMON_FAQ_DATA)
  const [organizationName, setOrganizationName] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const meta = STATIC_PUBLIC_META.faq
  usePageMeta({
    title: organizationName ? `${organizationName} よくある質問 | MMQ` : meta.title,
    description: meta.description,
    canonicalPath: slug ? `/${slug}/faq` : meta.path,
  })

  // 共通FAQをライセンス管理者組織から取得
  useEffect(() => {
    const fetchCommonFAQ = async () => {
      try {
        const { data } = await publicPageReadApi.getCommonFaqItems()

        if (data?.common_faq_items && Array.isArray(data.common_faq_items) && data.common_faq_items.length > 0) {
          setCommonFAQ(data.common_faq_items as FAQItem[])
        }
      } catch {
        // エラー時はデフォルトを使用
      }
    }

    fetchCommonFAQ()
  }, [])

  // 組織固有のFAQを取得
  useEffect(() => {
    if (!slug) {
      setLoading(false)
      return
    }

    const fetchOrgFAQ = async () => {
      try {
        logger.info('[FAQPage] Fetching FAQ for slug:', slug)
        const { data, error } = await publicPageReadApi.getOrganizationFaq(slug)

        if (error) {
          logger.error('[FAQPage] Error fetching FAQ:', error)
        }

        if (data) {
          logger.info('[FAQPage] Fetched FAQ items:', data.faq_items)
          setOrganizationName(data.name)
          if (data.faq_items && Array.isArray(data.faq_items)) {
            setOrganizationFAQ(data.faq_items as FAQItem[])
          }
        }
      } catch (err) {
        logger.error('[FAQPage] Exception:', err)
      } finally {
        setLoading(false)
      }
    }

    fetchOrgFAQ()
  }, [slug])

  // 組織固有FAQと共通FAQを結合
  const allFAQ = [...organizationFAQ, ...commonFAQ].map(replaceDuplicatedCancellationPolicy)

  // カテゴリーでグループ化
  const categories = Array.from(new Set(allFAQ.map(item => item.category || 'その他')))

  // 検索フィルター
  const filteredFAQ = allFAQ.filter(item =>
    item.question.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.answer.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const toggleItem = (index: number) => {
    const newOpenItems = new Set(openItems)
    if (newOpenItems.has(index)) {
      newOpenItems.delete(index)
    } else {
      newOpenItems.add(index)
    }
    setOpenItems(newOpenItems)
  }

  if (loading) {
    return (
      <PublicLayout headerWidthClassName="max-w-4xl px-4">
        <div className="flex items-center justify-center py-24">
          <div className="animate-spin h-8 w-8 border-4 border-t-transparent rounded-full" style={{ borderColor: `${THEME.primary} transparent ${THEME.primary} ${THEME.primary}` }} />
        </div>
      </PublicLayout>
    )
  }

  return (
    <PublicLayout headerWidthClassName="max-w-4xl px-4" organizationSlug={slug} organizationName={organizationName || undefined}>
      <JsonLd data={buildFaqJsonLd(allFAQ.map((item) => ({ question: item.question, answer: item.answer })))} />
      {/* ヒーロー */}
      <section 
        className="relative overflow-hidden py-12"
        style={{ backgroundColor: THEME.primary }}
      >
        <div 
          className="absolute top-0 right-0 w-48 h-48 opacity-20"
          style={{ 
            background: `radial-gradient(circle at center, ${THEME.accent} 0%, transparent 70%)`,
            transform: 'translate(30%, -30%)'
          }}
        />
        <div className="max-w-4xl mx-auto px-4 relative">
          <div className="flex items-center gap-2 text-white/80 text-sm mb-2">
            <Link to={slug ? `/${slug}` : '/'} className="hover:text-white transition-colors">
              {organizationName || 'ホーム'}
            </Link>
            <ChevronRight className="w-4 h-4" />
            <span>よくある質問</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-3">
            <HelpCircle className="w-8 h-8" />
            よくある質問
          </h1>
          <p className="text-white/80 mt-2">
            お問い合わせ前にこちらをご確認ください
          </p>
          {organizationName && (
            <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 bg-white/10 text-white text-sm">
              <Building2 className="w-4 h-4" />
              {organizationName}
            </div>
          )}
        </div>
      </section>

      {/* 検索 */}
      <section className="max-w-4xl mx-auto px-4 py-8">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="質問を検索..."
            className="pl-12 h-14 text-lg"
            style={{ borderRadius: 0 }}
          />
        </div>
      </section>

      {/* FAQ リスト */}
      <section className="max-w-4xl mx-auto px-4 pb-16">
        <div className="mb-8 border border-amber-300 bg-amber-50 p-4">
          <p className="ts-label text-amber-900">キャンセル条件を確認する</p>
          <p className="ts-body text-amber-900 mb-2">
            キャンセル料や受付期限は店舗ごとに違います。予約先の店舗のキャンセル規定をご確認ください。
          </p>
          <CancellationPolicyLink organizationSlug={slug} className="inline-flex items-center gap-1 underline text-amber-900" />
        </div>
        {searchTerm ? (
          // 検索結果
          <div className="space-y-3">
            {filteredFAQ.length === 0 ? (
              <div className="text-center py-12 text-gray-500">
                該当する質問が見つかりませんでした
              </div>
            ) : (
              filteredFAQ.map((item, index) => (
                <FAQAccordionItem
                  key={index}
                  item={item}
                  isOpen={openItems.has(index)}
                  onToggle={() => toggleItem(index)}
                />
              ))
            )}
          </div>
        ) : (
          // カテゴリー別表示
          <div className="space-y-8">
            {categories.map((category) => (
              <div key={category}>
                <h2 className="text-lg font-bold text-gray-900 mb-4 pb-2 border-b flex items-center gap-2">
                  <span 
                    className="w-1 h-6"
                    style={{ backgroundColor: THEME.primary }}
                  />
                  {category}
                  {organizationFAQ.some(f => (f.category || 'その他') === category) && (
                    <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded">
                      {organizationName}
                    </span>
                  )}
                </h2>
                <div className="space-y-3">
                  {allFAQ.filter(item => (item.category || 'その他') === category).map((item, index) => {
                    const globalIndex = allFAQ.findIndex(f => f === item)
                    return (
                      <FAQAccordionItem
                        key={index}
                        item={item}
                        isOpen={openItems.has(globalIndex)}
                        onToggle={() => toggleItem(globalIndex)}
                      />
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* お問い合わせ誘導 */}
        <div className="mt-16 p-8 bg-gray-50 border border-gray-200 text-center">
          <HelpCircle className="w-12 h-12 mx-auto mb-4 text-gray-400" />
          <h3 className="text-lg font-bold text-gray-900 mb-2">
            解決しませんでしたか？
          </h3>
          <p className="text-gray-600 mb-6">
            お探しの回答が見つからない場合は、お気軽にお問い合わせください。
          </p>
          <Link to="/contact">
            <button
              className="px-8 py-3 text-white font-semibold transition-colors hover:opacity-90"
              style={{ backgroundColor: THEME.primary }}
            >
              お問い合わせ
            </button>
          </Link>
        </div>
      </section>
    </PublicLayout>
  )
}

// アコーディオンアイテム
function FAQAccordionItem({ 
  item, 
  isOpen, 
  onToggle 
}: { 
  item: FAQItem
  isOpen: boolean
  onToggle: () => void
}) {
  return (
    <div className="border border-gray-200 bg-white">
      <button
        onClick={onToggle}
        className="w-full px-6 py-4 flex items-start justify-between text-left hover:bg-gray-50 transition-colors"
      >
        <span className="font-medium text-gray-900 pr-4">
          Q. {item.question}
        </span>
        <ChevronDown 
          className={cn(
            "w-5 h-5 text-gray-400 flex-shrink-0 transition-transform",
            isOpen && "rotate-180"
          )}
        />
      </button>
      <div 
        className={cn(
          "overflow-hidden transition-all duration-300",
          isOpen ? "max-h-96" : "max-h-0"
        )}
      >
        <div className="px-6 pb-4 text-gray-600 border-t border-gray-100 pt-4 whitespace-pre-line">
          A. {item.answer}
        </div>
      </div>
    </div>
  )
}
