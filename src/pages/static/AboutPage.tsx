/**
 * 運営会社情報ページ
 * @path /company（/about はサービス紹介ページ）
 * 2026-12-05 えいきち決定で、見本の「白い箱・戻るボタン」の形にそろえた（中身は以前と同じ）。
 */
import { Link } from 'react-router-dom'
import { StaticBox, StaticPageShell } from '@/components/renewal/StaticPageShell'

const COMPANY_ROWS: Array<{ label: string; value: React.ReactNode }> = [
  { label: 'サービス名', value: 'MMQ' },
  { label: '運営', value: 'Queens Waltz' },
  { label: 'サービス開始', value: '2026年3月' },
  {
    label: '事業内容',
    value: (
      <ul className="list-disc space-y-1 pl-4">
        <li>マーダーミステリー予約プラットフォームの運営</li>
        <li>店舗管理システムの開発・提供</li>
      </ul>
    ),
  },
  {
    label: 'お問い合わせ',
    value: (
      <>
        <Link to="/contact" className="underline underline-offset-4">お問い合わせフォーム</Link>よりご連絡ください
      </>
    ),
  },
]

const LINKS = [
  { to: '/contact', label: 'お問い合わせ', note: 'フォームから送信' },
  { to: '/faq', label: 'よくある質問', note: 'FAQを確認' },
  { to: '/', label: 'サービストップ', note: 'MMQを見る' },
]

export function AboutPage() {
  return (
    <StaticPageShell title="運営会社">
      <StaticBox title="会社概要" testId="about-company">
        <dl className="divide-y divide-gray-200 border-y border-gray-200 text-sm">
          {COMPANY_ROWS.map((row) => (
            <div key={row.label} className="flex gap-3 py-3">
              <dt className="w-24 shrink-0 font-bold text-gray-900">{row.label}</dt>
              <dd className="min-w-0 flex-1 text-gray-700">{row.value}</dd>
            </div>
          ))}
        </dl>
      </StaticBox>

      <StaticBox title="ミッション">
        <p className="bg-gray-50 px-4 py-5 text-center text-base font-bold leading-relaxed text-gray-800">
          「マーダーミステリーの素晴らしい体験を、
          <br />
          より多くの人に届ける」
        </p>
        <p className="mt-4 text-sm leading-relaxed text-gray-700">
          私たちは、マーダーミステリーという素晴らしいエンターテインメントをより多くの人に知ってもらい、体験してもらうことを目指しています。
        </p>
        <p className="mt-3 text-sm leading-relaxed text-gray-700">
          店舗運営者様には使いやすい管理ツールを提供し、プレイヤーの皆様には簡単にシナリオを探して予約できるプラットフォームを提供することで、マーダーミステリー業界全体の発展に貢献します。
        </p>
      </StaticBox>

      <StaticBox title="お問い合わせ">
        <div className="divide-y divide-gray-200 border-y border-gray-200">
          {LINKS.map((l) => (
            <Link key={l.to} to={l.to} className="flex items-center justify-between py-3 text-sm">
              <span>
                <span className="font-bold text-gray-900">{l.label}</span>
                <span className="ml-2 text-muted-foreground">{l.note}</span>
              </span>
              <span aria-hidden className="text-gray-400">›</span>
            </Link>
          ))}
        </div>
      </StaticBox>
    </StaticPageShell>
  )
}
