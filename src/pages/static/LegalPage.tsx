/**
 * 特定商取引法に基づく表記ページ
 * @path /legal
 */
import { StaticPageShell } from '@/components/renewal/StaticPageShell'
import { Link } from 'react-router-dom'
import { buildPublicCancellationPolicyPath, getOrganizationSlugFromPath } from '@/lib/publicBookingPath'


export function LegalPage() {
  const organizationSlug = getOrganizationSlugFromPath()
  return (
    <StaticPageShell title="特定商取引法に基づく表記" organizationSlug={organizationSlug}>
      <div className="border border-gray-200 bg-white px-4 py-5">
        <div className="bg-white border border-gray-200 overflow-hidden">
          <table className="w-full">
            <tbody className="divide-y divide-gray-200">
              <tr>
                <th className="bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900 w-1/3">
                  サービス名
                </th>
                <td className="px-6 py-4 text-sm text-gray-700">
                  MMQ
                </td>
              </tr>
              <tr>
                <th className="bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900">
                  運営
                </th>
                <td className="px-6 py-4 text-sm text-gray-700">
                  Queens Waltz
                </td>
              </tr>
              <tr>
                <th className="bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900">
                  お問い合わせ
                </th>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <Link to="/contact" className="text-red-600 hover:underline">お問い合わせフォーム</Link>よりご連絡ください
                </td>
              </tr>
              <tr>
                <th className="bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900">
                  販売URL
                </th>
                <td className="px-6 py-4 text-sm text-gray-700">
                  https://mmq.game
                </td>
              </tr>
              <tr>
                <th className="bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900">
                  販売価格
                </th>
                <td className="px-6 py-4 text-sm text-gray-700">
                  各シナリオ・公演ごとに表示される価格に準じます。<br />
                  価格は税込表示です。
                </td>
              </tr>
              <tr>
                <th className="bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900">
                  商品代金以外の必要料金
                </th>
                <td className="px-6 py-4 text-sm text-gray-700">
                  なし<br />
                  <span className="text-gray-500 text-xs">※インターネット接続料金、通信料金はお客様のご負担となります</span>
                </td>
              </tr>
              <tr>
                <th className="bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900">
                  支払方法
                </th>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <ul className="list-disc pl-4 space-y-1">
                    <li>クレジットカード決済</li>
                    <li>店頭での現金決済</li>
                  </ul>
                </td>
              </tr>
              <tr>
                <th className="bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900">
                  支払時期
                </th>
                <td className="px-6 py-4 text-sm text-gray-700">
                  予約確定時または来店時
                </td>
              </tr>
              <tr>
                <th className="bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900">
                  サービス提供時期
                </th>
                <td className="px-6 py-4 text-sm text-gray-700">
                  予約いただいた公演日時にサービスを提供いたします。
                </td>
              </tr>
              <tr>
                <th className="bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900">
                  返品・キャンセルについて
                </th>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <p className="mb-2">
                    予約のキャンセルは、各店舗の定めるキャンセルポリシーに従います。
                  </p>
                  <p className="text-gray-500 text-xs">
                    詳細は<Link to={buildPublicCancellationPolicyPath(organizationSlug)} className="text-red-600 hover:underline">キャンセルポリシー</Link>をご確認ください。
                  </p>
                </td>
              </tr>
              <tr>
                <th className="bg-gray-50 px-6 py-4 text-left text-sm font-semibold text-gray-900">
                  動作環境
                </th>
                <td className="px-6 py-4 text-sm text-gray-700">
                  <p className="mb-2">推奨ブラウザ:</p>
                  <ul className="list-disc pl-4 space-y-1 text-gray-500">
                    <li>Google Chrome 最新版</li>
                    <li>Safari 最新版</li>
                    <li>Firefox 最新版</li>
                    <li>Microsoft Edge 最新版</li>
                  </ul>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </StaticPageShell>
  )
}
