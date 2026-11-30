/**
 * 予約詳細・人数を変える・予約の取り消し（Figma「プロトタイプ（スマホ全画面）」74:671 / 74:737 / 74:779）の共通部品。
 * 灰色の地に白い区画を重ね、見出し（17px 太字）→ 左に項目名・右に値の行、の形にそろえる。
 */
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** 画面の地の色（区画の間に見える薄い灰色） */
export const DETAIL_PAGE_BG = 'bg-[#f4f4f2]'

/** 白い区画（予約詳細は画面の幅いっぱい、人数変更・取消は左右に余白を空けた箱） */
export function DetailSection({ title, children, boxed = false, className, testId }: {
  title?: ReactNode
  children: ReactNode
  boxed?: boolean
  className?: string
  testId?: string
}) {
  return (
    <section
      className={cn('bg-white px-4 py-5', boxed && 'mx-3 border border-gray-200', className)}
      data-testid={testId}
    >
      {title && <h2 className="mb-3 text-lg font-bold">{title}</h2>}
      {children}
    </section>
  )
}

/** 左に項目名・右に値の行の並び（行の間に細い線） */
export function DetailRows({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn('divide-y divide-gray-200 border-t border-gray-200', className)}>{children}</dl>
}

export function DetailRow({ label, children, testId }: { label: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-4" data-testid={testId}>
      <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-base">{children}</dd>
    </div>
  )
}

/** 主ボタン（黒地 or 赤地）・副ボタン（白地に枠線） */
export const PRIMARY_BUTTON = 'flex h-[52px] w-full items-center justify-center bg-[#111] text-base font-bold text-white disabled:opacity-40'
export const DANGER_BUTTON = 'flex h-[52px] w-full items-center justify-center bg-[#E60012] text-base font-bold text-white disabled:opacity-40'
export const SECONDARY_BUTTON = 'flex h-[50px] w-full items-center justify-center border border-gray-300 bg-white text-base disabled:opacity-40'

export { SCHEDULE_ACTION_TILE as ACTION_TILE } from '@/components/patterns/schedule/scheduleActionStyle'
