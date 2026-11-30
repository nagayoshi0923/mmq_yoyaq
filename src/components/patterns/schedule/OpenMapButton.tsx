/** 「地図を開く」。店舗の住所で Google マップを新しいタブで開く（店舗に地図の URL があればそれを優先） */
import { MapPin } from 'lucide-react'
import { mapSearchUrl } from '@/lib/calendarEvent'
import { cn } from '@/lib/utils'
import { SCHEDULE_ACTION_BUTTON, SCHEDULE_ACTION_TILE } from './scheduleActionStyle'

interface OpenMapButtonProps {
  address: string | null | undefined
  mapUrl?: string | null
  className?: string
  testId?: string
  /** 四角いボタン（上にアイコン・下に「地図」）。予約詳細の上の並びで使う */
  tile?: boolean
}

export function OpenMapButton({ address, mapUrl, className, testId = 'open-map', tile = false }: OpenMapButtonProps) {
  const href = mapSearchUrl(address, mapUrl)
  if (!href) return null
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(tile ? SCHEDULE_ACTION_TILE : cn('inline-flex items-center justify-center border font-medium transition-colors', SCHEDULE_ACTION_BUTTON), className)}
      data-testid={testId}
    >
      <MapPin className={tile ? 'w-5 h-5' : 'w-4 h-4'} aria-hidden="true" />
      {tile ? '地図' : '地図を開く'}
    </a>
  )
}
