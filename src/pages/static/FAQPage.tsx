/**
 * よくある質問（FAQ）ページ
 * @path /faq または /:slug/faq
 */
import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { StaticBox, StaticPageShell } from '@/components/renewal/StaticPageShell'
import { ChevronDown, Search, Loader2 } from 'lucide-react'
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

  const title = organizationName ? `${organizationName} よくある質問` : 'よくある質問'

  if (loading) {
    return (
      <StaticPageShell title="よくある質問" organizationSlug={slug}>
        <StaticBox>
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-gray-400" aria-hidden="true" />
          </div>
        </StaticBox>
      </StaticPageShell>
    )
  }

  const renderItems = (items: FAQItem[]) => (
    <div className="divide-y divide-gray-200 border-y border-gray-200">
      {items.map((item) => {
        const globalIndex = allFAQ.indexOf(item)
        return (
          <FAQAccordionItem
            key={globalIndex}
            item={item}
            isOpen={openItems.has(globalIndex)}
            onToggle={() => toggleItem(globalIndex)}
          />
        )
      })}
    </div>
  )

  return (
    <StaticPageShell title={title} organizationSlug={slug} organizationName={organizationName || undefined}>
      <JsonLd data={buildFaqJsonLd(allFAQ.map((item) => ({ question: item.question, answer: item.answer })))} />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        <Input
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="質問を検索"
          aria-label="質問を検索"
          className="h-12 rounded-none border-gray-200 bg-white pl-9"
        />
      </div>

      <div className="border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-bold">キャンセル料と期限</p>
        <p className="mt-1 leading-relaxed">店舗ごとに違います。予約先の店舗のキャンセル規定をご確認ください。</p>
        <CancellationPolicyLink organizationSlug={slug} className="mt-2 inline-flex items-center gap-1 underline underline-offset-4" />
      </div>

      {searchTerm ? (
        <StaticBox title="検索結果">
          {filteredFAQ.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500">該当する質問が見つかりませんでした</p>
          ) : renderItems(filteredFAQ)}
        </StaticBox>
      ) : (
        categories.map((category) => (
          <StaticBox key={category} title={category}>
            {renderItems(allFAQ.filter(item => (item.category || 'その他') === category))}
          </StaticBox>
        ))
      )}

      <StaticBox title="解決しませんでしたか？">
        <p className="mb-4 text-sm leading-relaxed text-gray-700">お探しの回答が見つからない場合は、お問い合わせください。</p>
        <Link
          to={slug ? `/org/${slug}/contact` : '/contact'}
          className="flex h-[52px] w-full items-center justify-center bg-[#111] text-base font-bold text-white"
        >
          お問い合わせ
        </Link>
      </StaticBox>
    </StaticPageShell>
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
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="flex w-full items-start justify-between gap-3 py-3 text-left"
      >
        <span className="text-sm font-bold text-gray-900">Q. {item.question}</span>
        <ChevronDown className={cn('mt-0.5 h-4 w-4 shrink-0 text-gray-400 transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
      </button>
      {isOpen && (
        <div className="whitespace-pre-line pb-4 text-sm leading-relaxed text-gray-700">A. {item.answer}</div>
      )}
    </div>
  )
}
