/**
 * 規約・お問い合わせ・運営会社などの「読むページ」の共通の枠（2026-12-05 えいきち決定: 新しい見た目にそろえる）。
 * 見本（Figma「プロトタイプ（スマホ全画面）」）のはじめての方へ・キャンセル規定と同じ形:
 * 「‹ 画面名」の帯 + 灰色の背景に白い箱を縦に並べる。
 */
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { PageBar } from './PageBar'

export function StaticPageShell({
  title,
  organizationSlug,
  organizationName,
  children,
}: {
  title: string
  organizationSlug?: string | null
  organizationName?: string
  children: ReactNode
}) {
  const navigate = useNavigate()
  const base = organizationSlug ? `/${organizationSlug}` : ''
  return (
    <PublicLayout organizationSlug={organizationSlug || undefined} organizationName={organizationName}>
      <div className="min-h-screen bg-[#f4f4f2] pb-8">
        <PageBar title={title} onBack={() => (window.history.length > 1 ? navigate(-1) : navigate(base || '/'))} />
        <div className="mx-auto max-w-lg space-y-3 px-3 py-3" data-testid="static-page">{children}</div>
      </div>
    </PublicLayout>
  )
}

/** 白い箱（見出しは任意） */
export function StaticBox({ title, children, testId }: { title?: string; children: ReactNode; testId?: string }) {
  return (
    <section className="border border-gray-200 bg-white px-4 py-5" data-testid={testId}>
      {title && <h2 className="mb-3 text-lg font-bold">{title}</h2>}
      {children}
    </section>
  )
}
