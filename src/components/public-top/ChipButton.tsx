import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface ChipButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean
  tone?: 'primary' | 'green'
  primaryColor?: string
  /**
   * 選んだときの見せ方。'outline'（既定）は色の枠＋色の字。'fill' は色で塗って白い字
   * （貸切の候補日時の「朝・昼・夜」と同じ。貸切まわりの選択のトーンをそろえる。えいきち 2026-12-09）
   */
  selectedStyle?: 'outline' | 'fill'
  children: ReactNode
}

/** 丸い絞り込みチップ（押すと選択の印）。ポップオーバーの引き金にも使うので ref を渡す */
export const ChipButton = forwardRef<HTMLButtonElement, ChipButtonProps>(function ChipButton(
  { selected = false, tone = 'primary', primaryColor = '#E60012', selectedStyle: look = 'outline', className, children, style, ...rest },
  ref,
) {
  const color = tone === 'green' ? '#15803d' : primaryColor
  const selectedStyle = selected
    ? look === 'fill'
      ? { borderColor: color, backgroundColor: color, color: '#fff' }
      : { borderColor: color, color }
    : undefined
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={selected}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-none bg-white px-3 py-1.5 ts-13 leading-5 transition-colors',
        selected ? (look === 'fill' ? 'border font-bold' : 'border-2 font-bold') : 'border border-input text-foreground hover:bg-muted',
        className,
      )}
      style={{ ...selectedStyle, ...style }}
      {...rest}
    >
      {children}
    </button>
  )
})
