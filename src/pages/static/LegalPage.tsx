/**
 * 特定商取引法に基づく表記ページ
 * @path /legal
 */
import type { ReactNode } from 'react'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { MYPAGE_THEME as THEME } from '@/lib/theme'
import { Scale, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { buildPublicCancellationPolicyPath, getOrganizationSlugFromPath } from '@/lib/publicBookingPath'

/**
 * 表記に出す電話番号。公開リポジトリに番号を残さないため、Vercel の環境変数から読む。
 * 未設定のときは「請求があれば開示」の文言を出す。
 */
const LEGAL_CONTACT_PHONE = (import.meta.env.VITE_LEGAL_CONTACT_PHONE || '').trim()

/** 表の1行。見出しと本文の見た目をここだけで決める */
function LegalRow({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <tr>
      <th className={`bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900${wide ? ' w-1/3' : ''}`}>
        {label}
      </th>
      <td className="px-6 py-4 text-sm text-gray-700">
        {children}
      </td>
    </tr>
  )
}

export function LegalPage() {
  const organizationSlug = getOrganizationSlugFromPath()
  return (
    <PublicLayout organizationSlug={organizationSlug || undefined}>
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
            <Link to="/" className="hover:text-white transition-colors">ホーム</Link>
            <ChevronRight className="w-4 h-4" />
            <span>特定商取引法に基づく表記</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-3">
            <Scale className="w-8 h-8" />
            特定商取引法に基づく表記
          </h1>
        </div>
      </section>

      {/* コンテンツ */}
      <section className="max-w-4xl mx-auto px-4 py-12">
        <div className="bg-white border border-gray-200 overflow-hidden">
          <table className="w-full">
            <tbody className="divide-y divide-gray-200">
              <LegalRow label="サービス名" wide>
                MMQ
              </LegalRow>
              <LegalRow label="販売事業者">
                株式会社クインズワルツ
              </LegalRow>
              <LegalRow label="運営責任者">
                代表取締役 髙峯 舞
              </LegalRow>
              <LegalRow label="所在地">
                東京都新宿区百人町2-23-7 櫻井ビル202
              </LegalRow>
              <LegalRow label="電話番号">
                {LEGAL_CONTACT_PHONE ? (
                  LEGAL_CONTACT_PHONE
                ) : (
                  <>
                    ご請求があれば遅滞なく開示いたします。<br />
                    <span className="text-gray-500 text-xs">※<Link to="/contact" className="text-red-600 hover:underline">お問い合わせフォーム</Link>よりご請求ください</span>
                  </>
                )}
              </LegalRow>
              <LegalRow label="メールアドレス">
                queens.waltz@gmail.com
              </LegalRow>
              <LegalRow label="お問い合わせ">
                <Link to="/contact" className="text-red-600 hover:underline">お問い合わせフォーム</Link>よりご連絡ください
              </LegalRow>
              <LegalRow label="販売URL">
                https://mmq.game
              </LegalRow>
              <LegalRow label="販売価格">
                各シナリオ・公演ごとに表示される価格に準じます。<br />
                価格は税込表示です。
              </LegalRow>
              <LegalRow label="商品代金以外の必要料金">
                なし<br />
                <span className="text-gray-500 text-xs">※インターネット接続料金、通信料金はお客様のご負担となります</span>
              </LegalRow>
              <LegalRow label="支払方法">
                <ul className="list-disc pl-4 space-y-1">
                  <li>クレジットカード決済</li>
                  <li>店頭での現金決済</li>
                </ul>
              </LegalRow>
              <LegalRow label="支払時期">
                予約確定時または来店時
              </LegalRow>
              <LegalRow label="サービス提供時期">
                予約いただいた公演日時にサービスを提供いたします。
              </LegalRow>
              <LegalRow label="返品・キャンセルについて">
                <p className="mb-2">
                  予約のキャンセルは、各店舗の定めるキャンセルポリシーに従います。
                </p>
                <p className="text-gray-500 text-xs">
                  詳細は<Link to={buildPublicCancellationPolicyPath(organizationSlug)} className="text-red-600 hover:underline">キャンセルポリシー</Link>をご確認ください。
                </p>
              </LegalRow>
              <LegalRow label="動作環境">
                <p className="mb-2">推奨ブラウザ:</p>
                <ul className="list-disc pl-4 space-y-1 text-gray-500">
                  <li>Google Chrome 最新版</li>
                  <li>Safari 最新版</li>
                  <li>Firefox 最新版</li>
                  <li>Microsoft Edge 最新版</li>
                </ul>
              </LegalRow>
            </tbody>
          </table>
        </div>
      </section>
    </PublicLayout>
  )
}
