/**
 * 公演中止のお詫びクーポンを受け取る（Figma「プロトタイプ（スマホ全画面）」73:137 の形）。@path /coupon-claim#トークン
 */
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { apiClient } from '@/lib/apiClient'
import { PageBar } from '@/components/renewal/PageBar'
import { MMQ_RED } from '@/components/renewal/fonts'
import { formatJstDateJa } from '@/utils/jstDate'

type ClaimInfo = { claim_expires_at: string; display_name?: string; name: string; discount_amount: number; customer_terms?: string }
export function CouponClaim() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [token] = useState(() => {
    const fromUrl = window.location.hash.slice(1)
    if (/^[a-f0-9]{64}$/.test(fromUrl)) sessionStorage.setItem('privateCouponClaimToken', fromUrl)
    return fromUrl || sessionStorage.getItem('privateCouponClaimToken') || ''
  })
  const [info, setInfo] = useState<ClaimInfo | null>(null)
  const [result, setResult] = useState<{ already_claimed: boolean; expires_at: string } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!user || !token) return
    let cancelled = false
    apiClient.post<ClaimInfo>('/api/coupons?action=private-claim-info', { token })
      .then(data => { if (!cancelled) setInfo(data) })
      .catch(e => { if (!cancelled) setError(e.message) })
    return () => { cancelled = true }
  }, [user, token])
  const login = () => {
    // トークンを URL のクエリに出さないため、戻り先はタブ内に置き、ログイン画面に「消さない」と伝える
    sessionStorage.setItem('returnUrl', `/coupon-claim#${token}`)
    navigate('/login', { state: { keepReturnUrl: true } })
  }
  const claim = async () => {
    setBusy(true); setError('')
    try {
      setResult(await apiClient.post('/api/coupons?action=claim-private-coupon', { token }))
    } catch (e) { setError(e instanceof Error ? e.message : '受け取りに失敗しました') }
    finally { setBusy(false) }
  }
  const redButton = 'flex h-[52px] w-full items-center justify-center text-base font-bold text-white disabled:opacity-50'
  return (
    <div className="min-h-screen bg-[#f4f4f2] pb-8">
      <header className="flex h-12 items-center justify-between border-b border-gray-200 bg-white px-4">
        <Link to="/" className="text-xl font-black tracking-wider" style={{ color: MMQ_RED }}>MMQ</Link>
        <Link to="/mypage" className="text-sm">マイページ</Link>
      </header>
      <PageBar title="クーポン" onBack={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))} />
      <main className="mx-auto max-w-lg space-y-3 px-3 py-3">
        <section className="border border-gray-200 bg-white px-4 py-6 text-center">
          <h1 className="sr-only">公演中止のお詫びクーポン</h1>
          {info ? (
            <>
              <p className="text-4xl font-black" style={{ color: MMQ_RED }}>{info.discount_amount.toLocaleString()}円引</p>
              <h2 className="mt-2 text-lg font-bold">{info.display_name || info.name}</h2>
              <p className="mt-1 text-sm text-muted-foreground">受け取り期限 {formatJstDateJa(info.claim_expires_at)}</p>
            </>
          ) : (
            <h2 className="text-lg font-bold">公演中止のお詫びクーポン</h2>
          )}
          <p className="mt-3 text-left text-sm leading-relaxed">この貸切に参加予定だったお客様は、ご自身のアカウントで1枚お受け取りください。</p>

          <div className="mt-5">
            {!token ? <p className="text-sm text-muted-foreground">受け取りのURLから開いてください。</p> : !user ? (
              <button type="button" className={redButton} style={{ backgroundColor: MMQ_RED }} onClick={login}>ログイン・新規登録して受け取る</button>
            ) : result ? (
              <div className="space-y-3">
                <p className="font-bold">{result.already_claimed ? 'このアカウントでは受け取り済みです。' : 'クーポンを受け取りました。'}</p>
                <p className="text-sm text-muted-foreground">有効期限 {formatJstDateJa(result.expires_at)}</p>
                <button type="button" className="flex h-[52px] w-full items-center justify-center bg-[#111] text-base font-bold text-white" onClick={() => navigate('/mypage')}>マイページで見る</button>
              </div>
            ) : (
              <>
                <button type="button" className={redButton} style={{ backgroundColor: MMQ_RED }} disabled={!info || busy} onClick={claim}>{busy ? '受け取り中…' : '受け取る'}</button>
                <p className="mt-2 text-sm text-muted-foreground">受け取るとマイページのクーポンに入ります</p>
              </>
            )}
          </div>

          {error && (
            <div role="alert" className="mt-4 border border-red-300 bg-red-50 p-3 text-left text-sm text-red-700">
              <p>{error}</p>
              {error.includes('プロフィール') && (
                <button type="button" className="mt-2 flex h-[44px] w-full items-center justify-center border border-gray-300 bg-white text-foreground" onClick={() => navigate('/complete-profile?next=' + encodeURIComponent(`/coupon-claim#${token}`))}>プロフィールを登録する</button>
              )}
            </div>
          )}
        </section>

        <section className="border border-gray-200 bg-white px-4 py-5">
          <h2 className="text-lg font-bold">使い方</h2>
          <p className="mt-2 text-sm leading-relaxed">予約内容の確認画面で選ぶと、料金から引かれます。</p>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">受け取り日から6か月有効。マーダーミステリー公演限定。ボードゲーム・箱開け会には使えません。</p>
          {info?.customer_terms && <p className="mt-2 text-sm">{info.customer_terms}</p>}
        </section>
      </main>
    </div>
  )
}
