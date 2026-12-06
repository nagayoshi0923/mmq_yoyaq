/**
 * 使い方ガイド（/guide）と貸切の流れ（/guide/private）で共通の見た目の部品。
 * お客様画面の刷新（Figma「プロトタイプ（スマホ全画面）」74:411・74:827）に合わせ、
 * 灰色の地に白い箱を重ね、手順は黒い四角の番号で並べる。
 */
import type { MouseEvent, ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

/** 白い箱（見出し 17px 太字 → 中身） */
export function GuideBox({ title, children, id, className, testId }: { title?: ReactNode; children: ReactNode; id?: string; className?: string; testId?: string }) {
  return (
    <section id={id} className={cn('scroll-mt-28 border border-gray-200 bg-white px-4 py-5', className)} data-testid={testId}>
      {title && <h2 className="mb-3 text-lg font-bold">{title}</h2>}
      {children}
    </section>
  )
}

/** 黒い四角の番号と見出し・説明の手順（1〜4 など） */
export function NumberedSteps({ steps, testId }: { steps: ReadonlyArray<{ title: string; body: ReactNode }>; testId?: string }) {
  return (
    <ol className="divide-y divide-gray-200 border-b border-gray-200" data-testid={testId}>
      {steps.map((step, index) => (
        <li key={step.title} className="flex gap-3.5 py-4">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-[#111] text-base font-bold text-white" aria-hidden="true">{index + 1}</span>
          <div className="min-w-0">
            <h3 className="text-base font-bold">{step.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

export function StepHeading({ n, title, lead }: { n: number | string; title: string; lead?: string }) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center bg-[#111] font-bold text-white">{n}</div>
      <div className="min-w-0">
        <h2 className="text-lg font-bold">{title}</h2>
        {lead && <p className="ts-muted mt-0.5">{lead}</p>}
      </div>
    </div>
  )
}

/** くわしい説明の1節（白い箱） */
export function Section({ children, id, tinted: _tinted = false }: { children: ReactNode; id?: string; tinted?: boolean }) {
  return (
    <section id={id} className="scroll-mt-28 border border-gray-200 bg-white px-4 py-5">
      <div className="space-y-4">{children}</div>
    </section>
  )
}

export function SubStep({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="space-y-3 border border-gray-200 p-4">
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-[#111] ts-label">{n}</span>
        <h3 className="font-bold">{title}</h3>
      </div>
      {children}
    </div>
  )
}

export function Body({ children }: { children: ReactNode }) {
  return <p className="ts-body text-muted-foreground leading-relaxed">{children}</p>
}

export function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <h3 className="ts-label">Q. {q}</h3>
      <p className="ts-body text-muted-foreground leading-relaxed">{children}</p>
    </div>
  )
}

export type GuideEntry = {
  title: string
  description: string
  icon: ReactNode
  /** ほかのページへ行くとき */
  to?: string
  /** 同じページの節へスクロールするとき（要素の id） */
  scrollToId?: string
  testId?: string
}

function scrollToSection(event: MouseEvent<HTMLAnchorElement>, id: string) {
  const target = document.getElementById(id)
  if (!target) return
  event.preventDefault()
  target.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/** ヒーローのすぐ下に置く入口（PC は横並び、スマホは縦並び）。予約の流れと貸切の流れを行き来できるようにする */
export function GuideEntryLinks({ entries }: { entries: ReadonlyArray<GuideEntry> }) {
  const cols = entries.length > 1 ? 'sm:grid-cols-2' : ''
  return (
    <nav aria-label="ご案内の入口">
      <ul className={`grid gap-3 ${cols}`}>
        {entries.map(entry => {
          const inner = (
            <span className="flex h-full items-center gap-3 border border-gray-200 bg-white p-4 transition-colors hover:bg-gray-50">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center bg-[#111] text-white" aria-hidden="true">
                {entry.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{entry.title}</span>
                <span className="block ts-muted mt-0.5">{entry.description}</span>
              </span>
              <ArrowRight className="w-5 h-5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
            </span>
          )
          return (
            <li key={entry.title}>
              {entry.to ? (
                <Link to={entry.to} className="block h-full" data-testid={entry.testId}>{inner}</Link>
              ) : (
                <a
                  href={`#${entry.scrollToId}`}
                  className="block h-full"
                  data-testid={entry.testId}
                  onClick={event => entry.scrollToId && scrollToSection(event, entry.scrollToId)}
                >
                  {inner}
                </a>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
