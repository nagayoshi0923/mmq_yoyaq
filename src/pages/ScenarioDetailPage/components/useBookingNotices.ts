import { useEffect, useState } from 'react'
import { logger } from '@/utils/logger'
import { scenarioPageReadApi } from '@/lib/api/scenarioPageReadApi'
import { resolveOrganizationFromPathSegment } from '@/lib/organization'

export interface BookingNoticeItem {
  id: string
  content: string
  applicable_types: string[]
  store_id: string | null
  store_ids: string[] | null
  requires_pre_reading: boolean
  organization_id: string | null
}

/**
 * 組織の「予約注意事項」（設定 > 予約注意事項）のうち、この店舗・公演の種類に当たるもの。
 * 予約確認画面の注意事項と、予約詳細の「当日の注意」で同じものを出す。
 */
export function useBookingNotices({ mode = 'schedule', storeId = null, hasPreReading, organizationSlug }: {
  mode?: 'schedule' | 'private'
  storeId?: string | null
  hasPreReading?: boolean
  organizationSlug: string | null | undefined
}) {
  const [notices, setNotices] = useState<BookingNoticeItem[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let active = true
    const fetchNotices = async () => {
      try {
        if (!organizationSlug) {
          if (active) setNotices([])
          return
        }
        const organization = await resolveOrganizationFromPathSegment(organizationSlug, { requireActive: true })
        if (!organization) {
          if (active) setNotices([])
          return
        }
        // mode を DB の category 名に対応させる
        const categoryType = mode === 'schedule' ? 'open' : 'private'
        const { data, error } = await scenarioPageReadApi.listActiveBookingNotices(categoryType)
        if (error) throw error
        const filtered = ((data || []) as BookingNoticeItem[]).filter(notice => {
          const organizationMatch = notice.organization_id === organization.id
          // 店舗（store_ids 優先、後方互換で store_id も見る）
          const storeIds = notice.store_ids && notice.store_ids.length > 0 ? notice.store_ids : (notice.store_id ? [notice.store_id] : [])
          const storeMatch = storeIds.length === 0 || (storeId && storeIds.includes(storeId))
          // 事前読み込みが要る注意事項は、事前読み込みのある作品だけ
          const preReadingMatch = !notice.requires_pre_reading || hasPreReading === true
          return organizationMatch && storeMatch && preReadingMatch
        })
        if (active) setNotices(filtered)
      } catch (error) {
        logger.error('注意事項の取得に失敗:', error)
        if (active) setNotices([])
      } finally {
        if (active) setIsLoading(false)
      }
    }
    void fetchNotices()
    return () => { active = false }
  }, [mode, storeId, hasPreReading, organizationSlug])

  return { notices, isLoading }
}
