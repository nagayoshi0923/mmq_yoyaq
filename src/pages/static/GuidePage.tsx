/**
 * はじめての方へ（Figma「プロトタイプ（スマホ全画面）」74:411）
 * @path /guide（組織付き /{org}/guide も同じ）
 * 貸切の流れは別ページ（PrivateGuidePage.tsx、/guide/private）。
 *
 * 2026-11-30 お客様画面の刷新で、旧画面の画像つきの手順をやめて見本の短い形に作り直した
 * （マーダーミステリーとは → 遊ぶまでの流れ 1〜4 → 友だちだけで遊びたいとき → 公演を探す）。
 * 仕様や画面の文言を変えたら、このページの文も合わせる。
 */
import { useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { PageBar } from '@/components/renewal/PageBar'
import { PRIVATE_PURPLE, MMQ_RED } from '@/components/renewal/fonts'
import { JsonLd } from '@/components/seo/JsonLd'
import { usePageMeta } from '@/hooks/usePageMeta'
import { STATIC_PUBLIC_META, buildFaqJsonLd, MURDER_MYSTERY_FAQ } from '@/lib/seo'
import { GuideBox, NumberedSteps } from './guide/GuideParts'
import { privateGuidePath } from './guide/privateGuidePath'

export const BOOKING_GUIDE_STEPS = [
  { title: '作品を選ぶ', body: '人数・時間・初心者向けかで選べます。作品ページで、あらすじと公演の日程を見られます。' },
  { title: '公演の日を予約する', body: '1人からでも参加できます。人数がそろうと公演が成立します。ログインして、人数を選んで予約します。' },
  { title: '当日、店舗へ', body: '開演の10分前ごろに集合し、物語の中の人物になって話し合います（入店できる時間は予約詳細の「当日の注意」でご確認ください）。お支払いは当日、店舗で。' },
  { title: '遊んだ作品を記録', body: 'マイページのアルバムに残ります。人数の変更・取り消しもマイページの予約詳細からできます。' },
] as const

export function GuidePage({ organizationSlug }: { organizationSlug?: string | null }) {
  const navigate = useNavigate()
  const { search } = useLocation()
  const privatePath = privateGuidePath(organizationSlug)
  const base = organizationSlug ? `/${organizationSlug}` : ''
  // 以前の「貸切の流れ」のリンク（?section=private）は、独立した貸切の流れのページへ移す
  useEffect(() => {
    if (new URLSearchParams(search).get('section') === 'private') navigate(privatePath, { replace: true })
  }, [navigate, privatePath, search])
  const meta = STATIC_PUBLIC_META.guide
  usePageMeta({ title: meta.title, description: meta.description, canonicalPath: meta.path })

  return (
    <PublicLayout>
      <JsonLd data={buildFaqJsonLd([...MURDER_MYSTERY_FAQ])} />
      <div className="min-h-screen bg-[#f4f4f2] pb-8">
        <PageBar title="はじめての方へ" onBack={() => (window.history.length > 1 ? navigate(-1) : navigate(base || '/'))} />
        <div className="mx-auto max-w-lg space-y-3 px-3 py-3">
          <GuideBox title="マーダーミステリーとは">
            <p className="text-sm leading-relaxed">
              参加者それぞれが物語の登場人物になり、話し合って事件の真相にたどり着く遊びです。
              配られた台本を読んで、自分の役の秘密や目的を持ったまま、ほかの人物と話して手がかりを集めます。
              同じ作品は原則一度きり。スタッフがルールを説明するので、初めての方も楽しめます。
            </p>
          </GuideBox>

          <GuideBox title="遊ぶまでの流れ">
            <NumberedSteps steps={BOOKING_GUIDE_STEPS} />
          </GuideBox>

          <GuideBox title="友だちだけで遊びたいとき">
            <p className="text-sm leading-relaxed">貸切なら、好きな日に友だちだけで遊べます。</p>
            <Link
              to={privatePath}
              className="mt-3 flex h-[50px] w-full items-center justify-center border bg-white text-sm font-bold"
              style={{ borderColor: PRIVATE_PURPLE, color: PRIVATE_PURPLE }}
              data-testid="guide-private-link"
            >
              貸切の遊び方
            </Link>
          </GuideBox>

          <GuideBox>
            <Link
              to={base || '/'}
              className="flex h-[52px] w-full items-center justify-center text-base font-bold text-white"
              style={{ backgroundColor: MMQ_RED }}
              data-testid="guide-search"
            >
              公演を探す
            </Link>
            <p className="mt-3 text-center text-sm text-muted-foreground">
              分からないことは<Link to={`${base}/faq`} className="mx-0.5 underline underline-offset-4">よくある質問</Link>もご覧ください。
            </p>
          </GuideBox>
        </div>
      </div>
    </PublicLayout>
  )
}
