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
import { CancellationPolicyLink } from '@/components/patterns/cancellation/CancellationPolicyView'
import { usePageMeta } from '@/hooks/usePageMeta'
import { JsonLd } from '@/components/seo/JsonLd'
import { STATIC_PUBLIC_META, buildFaqJsonLd } from '@/lib/seo'

interface FAQPageProps {
  organizationSlug?: string
}

const CANCELLATION_POLICY_GUIDANCE = 'キャンセル条件・受付期限・料金の計算基準は店舗ごとに異なります。このページの案内から、予約先店舗の最新キャンセルポリシーをご確認ください。'

function replaceDuplicatedCancellationPolicy(item: FAQItem): FAQItem {
  const isCancellationQuestion = item.question.includes('キャンセル')
  const mentionsPolicyCondition = /(キャンセル料|キャンセル料金|キャンセル規定|キャンセルポリシー|期限|いつまで|何日前|何時間前)/.test(item.question)
    || /(?:\d+\s*%|\d+\s*(?:日|時間)前|前日|当日)/.test(item.answer)
  const isPolicyQuestion = isCancellationQuestion && mentionsPolicyCondition

  return isPolicyQuestion
    ? { ...item, answer: CANCELLATION_POLICY_GUIDANCE }
    : item
}

// 共通FAQ（MMQ汎用）- exportして他で再利用
export const COMMON_FAQ_DATA: FAQItem[] = [
  // 予約について
  {
    category: '予約について',
    question: '予約はいつまでにすればいいですか？',
    answer: '▼オープン公演\n公演開始まで予約可能です。ただし、満席の場合は締め切りとなりますので、お早めのご予約をおすすめします。\n▼貸切公演\n公演日の14日前まで受け付けています（店舗によって異なる場合があります）。休日は申し込みが多いため、お早めにお申し込みください。',
  },
  {
    category: '予約について',
    question: '予約の変更はできますか？',
    answer: 'マイページから人数の変更・キャンセルができます（日付の変更はできません）。人数の変更（増やす・減らす）は公演の24時間前まで、無料のキャンセルは予約先店舗のキャンセルポリシーの期限までです（店舗によって異なる場合があります）。ただし、空き状況によってはご希望の人数に変更できない場合があります。',
  },
  {
    category: '予約について',
    question: '何人から予約できますか？',
    answer: '1名様からご予約いただけます。シナリオによって最少催行人数が設定されている場合がありますので、各シナリオの詳細をご確認ください。',
  },
  {
    category: '予約について',
    question: '友達と一緒に参加したい場合はどうすればいいですか？',
    answer: '予約時に参加人数を入力していただくか、別々にご予約いただき同じ公演を選択していただければ大丈夫です。',
  },
  // キャンセルについて
  {
    category: 'キャンセルについて',
    question: 'キャンセル料はかかりますか？',
    answer: CANCELLATION_POLICY_GUIDANCE,
  },
  {
    category: 'キャンセルについて',
    question: 'キャンセル方法を教えてください',
    answer: 'マイページの予約一覧から該当の予約を選択し、「キャンセル」ボタンを押してください。キャンセルの受付期限を過ぎるとマイページからは取り消せません。その場合はマイページの予約詳細にある「店舗に問い合わせる」からご連絡ください（予約番号が入った状態で送れます）。',
  },
  // 参加について
  {
    category: '参加について',
    question: 'オープン公演の開催・中止はいつ決まりますか？',
    answer: '開催・中止は、予約先店舗のキャンセルポリシーに書いてある時刻（多くの店舗では公演開始の4時間前）に判断します。中止の場合はメールでお知らせし、参加料金はかかりません。最低開催人数にあと少しで届く場合は、追加で募集してから判断することがあります。',
  },
  {
    category: '参加について',
    question: '初めてでも参加できますか？',
    answer: 'もちろん参加できます！スタッフが丁寧にルール説明を行いますので、初めての方でも安心してお楽しみいただけます。',
  },
  {
    category: '参加について',
    question: '何を持っていけばいいですか？',
    answer: '特に必要な持ち物はありません。筆記用具は店舗でご用意しています。事前読み物があるシナリオは、事前にお読みいただくか、店舗で読む時間を設けます。',
  },
  {
    category: '参加について',
    question: '何分前に到着すればいいですか？',
    answer: '開始時刻の10〜15分前にご到着ください。初めての方は受付手続きがありますので、少し余裕を持ってお越しください。',
  },
  {
    category: '参加について',
    question: '途中参加・途中退出はできますか？',
    answer: 'マーダーミステリーは参加者全員で物語を進めるため、途中参加・途中退出はできません。公演時間を確認の上、最後まで参加できる日程でご予約ください。',
  },
  // 貸切について
  {
    category: '貸切について',
    question: '貸切とは何ですか？',
    answer: '知らない人と一緒ではなく、お友達やグループだけでシナリオを体験できるプランです。',
  },
  {
    category: '貸切について',
    question: '貸切の料金はどうなりますか？',
    answer: '貸切の場合、シナリオの最大人数分の参加料金がベースとなります。詳細は各店舗にお問い合わせください。',
  },
  // その他
  {
    category: 'その他',
    question: '年齢制限はありますか？',
    answer: 'シナリオによって推奨年齢が異なります。一般的には中学生以上を推奨しています。成人向けのシナリオもありますので、各シナリオの詳細をご確認ください。',
  },
  {
    category: 'その他',
    question: 'クーポンはどの店舗で使えますか？',
    answer: 'クーポンは、発行された店舗グループの店舗でのみご利用いただけます。使える店舗はマイページのクーポンに表示しています。',
  },
]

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
      <PublicLayout>
        <div className="flex items-center justify-center py-24">
          <div className="animate-spin h-8 w-8 border-4 border-t-transparent rounded-full" style={{ borderColor: `${THEME.primary} transparent ${THEME.primary} ${THEME.primary}` }} />
        </div>
      </PublicLayout>
    )
  }

  return (
    <PublicLayout organizationSlug={slug} organizationName={organizationName || undefined}>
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
