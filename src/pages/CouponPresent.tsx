/**
 * クーポンを受け取る（Figma「プロトタイプ（スマホ全画面）」73:137）。
 * 新規登録完了後にクーポン付与を表示 + 使い方を案内するページ
 * 予約に適用済みのクーポンがあれば「この予約に適用済み」を出し、来店時に「もぎる（来店確認）」を押せる（社長決定 B、2026-10-20）
 * @path /coupon-present
 */
import { useState, useEffect, useMemo } from 'react'
import { Loader2 } from 'lucide-react'
import { PageBar } from '@/components/renewal/PageBar'
import { MMQ_RED } from '@/components/renewal/fonts'
import { supabase } from '@/lib/supabase'
import { couponPageReadApi } from '@/lib/api/couponPageReadApi'
import { logger } from '@/utils/logger'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { safeRedirectAfterProfileCompletion } from '@/lib/utils'
import { getCurrentOrganizationId } from '@/lib/organization'
import { formatJstDateJa } from '@/utils/jstDate'
import { AppliedCouponsSection } from '@/pages/MyPage/components/AppliedCouponsSection'
import { useCouponsQuery, useRedeemCouponUsageMutation } from '@/pages/MyPage/hooks/useCouponsQuery'
import { listAppliedCoupons } from '@/pages/MyPage/utils/appliedCoupons'

interface CouponInfo {
  id: string
  campaign_name: string
  description: string
  discount_type: 'fixed' | 'percentage'
  discount_amount: number
  uses_remaining: number
  expires_at: string
}

export function CouponPresent() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [coupons, setCoupons] = useState<CouponInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [userName, setUserName] = useState('')
  // 予約に適用済みのクーポン（予約時に消費済み。来店時に「もぎる」で来店確認だけ付ける）
  const { data: allCoupons = [] } = useCouponsQuery()
  const redeemMutation = useRedeemCouponUsageMutation()
  const appliedCoupons = useMemo(() => listAppliedCoupons(allCoupons, new Date()), [allCoupons])
  
  const nextUrl = useMemo(() => {
    const nextParam = searchParams.get('next')
    return safeRedirectAfterProfileCompletion(nextParam, '/')
  }, [searchParams])

  useEffect(() => {
    const fetchCoupons = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        
        if (!session?.user) {
          logger.warn('セッションが見つかりません')
          setLoading(false)
          return
        }

        const { data: customer } = await couponPageReadApi.findCustomerByUserId(session.user.id)

        if (customer) {
          setUserName(customer.name || '')

          const { data: customerCoupons, error } = await couponPageReadApi.listActiveCoupons(customer.id)

          if (error) {
            logger.error('クーポン取得エラー:', error)
          } else if (customerCoupons) {
            const formattedCoupons: CouponInfo[] = customerCoupons
              .filter(c => c.coupon_campaigns)
              .map(c => ({
                id: c.id,
                campaign_name: (c.coupon_campaigns as any).name,
                description: (c.coupon_campaigns as any).description || '',
                discount_type: (c.coupon_campaigns as any).discount_type,
                discount_amount: (c.coupon_campaigns as any).discount_amount,
                uses_remaining: c.uses_remaining,
                expires_at: c.expires_at
              }))
            setCoupons(formattedCoupons)
          }
        }
      } catch (err) {
        logger.error('データ取得エラー:', err)
      } finally {
        setLoading(false)
      }
    }

    fetchCoupons()
  }, [])

  const formatDiscount = (type: 'fixed' | 'percentage', amount: number) =>
    type === 'fixed' ? `${amount.toLocaleString()}円引` : `${amount}%引`

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f4f2]">
        <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />読み込み中...</p>
      </div>
    )
  }

  const primaryTo = nextUrl === '/' ? '/mypage' : nextUrl
  const primaryLabel = nextUrl === '/' ? 'マイページでクーポンを見る' : '元の画面に戻って続ける'

  return (
    <div className="min-h-screen bg-[#f4f4f2] pb-8">
      <header className="flex h-12 items-center justify-between border-b border-gray-200 bg-white px-4">
        <Link to="/" className="text-xl font-black tracking-wider" style={{ color: MMQ_RED }}>MMQ</Link>
        <Link to="/mypage" className="text-sm">マイページ</Link>
      </header>
      <PageBar title="クーポン" onBack={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))} />

      <main className="mx-auto max-w-lg space-y-3 px-3 py-3">
        {userName && <p className="px-1 text-sm">{userName}様、ご登録ありがとうございます。</p>}

        {coupons.length > 0 ? coupons.map(coupon => (
          <section key={coupon.id} className="border border-gray-200 bg-white px-4 py-6 text-center" data-testid="coupon-present-card">
            <p className="text-4xl font-black" style={{ color: MMQ_RED }}>{formatDiscount(coupon.discount_type, coupon.discount_amount)}</p>
            <h2 className="mt-2 text-lg font-bold">{coupon.campaign_name}</h2>
            <p className="mt-1 text-sm text-muted-foreground">期限 {formatJstDateJa(coupon.expires_at)}・残り{coupon.uses_remaining}回</p>
            {coupon.description && <p className="mt-2 text-sm text-muted-foreground">{coupon.description}</p>}
            <p className="mt-4 bg-[#f4f4f2] px-3 py-2 text-sm">受け取り済みです。マイページのクーポンに入っています。</p>
          </section>
        )) : (
          <section className="border border-gray-200 bg-white px-4 py-6 text-center">
            <p className="text-sm text-muted-foreground">いま使えるクーポンはありません</p>
          </section>
        )}

        <AppliedCouponsSection
          cards={appliedCoupons}
          onRedeem={usageId => redeemMutation.mutateAsync(usageId)}
          redeeming={redeemMutation.isPending}
        />

        {/* 予約の途中で登録した人には、すぐ戻れるボタンを使い方より上に出す（点検 1） */}
        {nextUrl !== '/' && (
          <Link to={nextUrl} className="flex h-[52px] w-full items-center justify-center text-base font-bold text-white" style={{ backgroundColor: MMQ_RED }}>
            元の画面に戻って続ける
          </Link>
        )}

        <section className="border border-gray-200 bg-white px-4 py-5" data-testid="applied-coupon-guide">
          <h2 className="text-lg font-bold">使い方</h2>
          <p className="mt-2 text-sm leading-relaxed">予約内容の確認画面でクーポンを選ぶと、料金から引かれます。</p>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            来店したら、マイページのクーポンの「この予約に適用済み」で「もぎる（来店確認）」をスタッフの前で押してください。押してもクーポンが新たに使われることはありません。
          </p>
          <ul className="mt-3 space-y-1 bg-[#f4f4f2] px-4 py-3 text-sm">
            <li>・MMQ で予約した公演に使えます（貸切も使えます）</li>
            <li>・1回の予約につき1枚、ほかのクーポンとは一緒に使えません</li>
            <li>・貸切で使うときは、貸切のグループに入ってください</li>
          </ul>
        </section>

        <section className="space-y-3 border border-gray-200 bg-white px-4 py-5">
          {/* 予約の途中で登録した人は、元の画面（選んでいた公演・招待ページ）へ戻るのを主にする（点検 1） */}
          <Link to={primaryTo} className="flex h-[52px] w-full items-center justify-center bg-[#111] text-base font-bold text-white">{primaryLabel}</Link>
          <Link to={nextUrl === '/' ? '/' : '/mypage'} className="flex h-[50px] w-full items-center justify-center border border-gray-300 bg-white text-base">
            {nextUrl === '/' ? '公演を探す' : 'マイページでクーポンを見る'}
          </Link>
        </section>
      </main>
    </div>
  )
}
