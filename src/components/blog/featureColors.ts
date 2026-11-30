import type { BlogPostType } from '@/types'

/** 特集の種類ごとの地の色（画像が無いとき・見出しの帯。Figma「プロトタイプ（スマホ全画面）」78:2） */
export const FEATURE_TYPE_BG: Record<BlogPostType, string> = {
  campaign: '#8A1C1C',
  category_feature: '#1F2A44',
  character_feature: '#2E4A5A',
  news: '#3B3B3B',
}
