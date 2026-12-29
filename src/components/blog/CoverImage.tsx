/**
 * 記事のカバー画像。作品の縦長の画像を横長の枠に入れても切れないよう、
 * 同じ画像をぼかして敷いた上に、画像全体を収めて出す（横長の画像はほぼ枠いっぱいになる）。
 */
import { getOptimizedImageUrl } from '@/utils/imageUtils'
import { cn } from '@/lib/utils'

export function CoverImage({ src, alt = '', width = 720, fallbackColor, className, eager }: {
  src: string | null | undefined
  alt?: string
  /** 読み込む画像の幅（px） */
  width?: number
  /** 画像が無いときの地の色 */
  fallbackColor: string
  className?: string
  eager?: boolean
}) {
  const img = src ? (getOptimizedImageUrl(src, { width, format: 'webp', quality: 75 }) || src) : null
  return (
    <div className={cn('relative overflow-hidden', className)} style={{ backgroundColor: fallbackColor }}>
      {img && (
        <>
          <img src={img} alt="" aria-hidden loading={eager ? 'eager' : 'lazy'} className="absolute inset-0 h-full w-full scale-110 object-cover opacity-70 blur-xl" />
          <img src={img} alt={alt} loading={eager ? 'eager' : 'lazy'} className="relative h-full w-full object-contain" />
        </>
      )}
    </div>
  )
}

/** 記事の種類ごとの地の色（画像が無いとき・ラベルの文字色） */
export const POST_TYPE_COLOR: Record<string, string> = {
  campaign: '#8A1C1C',
  category_feature: '#1F2A44',
  character_feature: '#2E4A5A',
  news: '#3B3B3B',
}
