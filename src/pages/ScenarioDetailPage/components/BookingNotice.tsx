import { memo, useState, useEffect, type ReactNode } from 'react'
import { logger } from '@/utils/logger'
import { Card, CardContent } from '@/components/ui/card'
import { ChevronDown, Loader2 } from 'lucide-react'
import {
  CancellationPolicyLink,
  CancellationPolicyView,
} from '@/components/patterns/cancellation/CancellationPolicyView'
import { getOrganizationSlugFromPath } from '@/lib/publicBookingPath'
import { useBookingNotices } from './useBookingNotices'
import {
  fetchPublicCancellationPolicies,
  type PublicCancellationPolicy,
} from '@/lib/publicCancellationPolicy'

export interface BookingNoticeProps {
  reservationDeadlineHours?: number
  hasPreReading?: boolean
  mode?: 'schedule' | 'private'
  storeId?: string | null
  /** 貸切で複数の店舗に申し込むとき。店舗ごとのキャンセルポリシーを並べて出す（#1043） */
  storeIds?: string[] | null
  eventId?: string | null
  scenarioMasterId?: string | null
  organizationSlug?: string | null
  /**
   * 予約に固定された規定（申込時のスナップショット）。渡すと、いまの公開規定を読まずにこれを出す（主催者の引き継ぎの確認画面）。
   * 「公開ページで確認」はそのまま残す。
   */
  fixedPolicy?: ReactNode
  /** キャンセルポリシーを最初から開いておく */
  defaultPolicyOpen?: boolean
  /** キャンセルポリシーの開閉と「公開ページで確認」を出さない（同じ画面の「キャンセルについて」で案内済みのとき） */
  hidePolicy?: boolean
}

export const BookingNotice = memo(function BookingNotice({
  reservationDeadlineHours,
  hasPreReading,
  mode = 'schedule',
  storeId = null,
  storeIds = null,
  eventId = null,
  scenarioMasterId = null,
  organizationSlug = null,
  fixedPolicy,
  defaultPolicyOpen = false,
  hidePolicy = false,
}: BookingNoticeProps) {
  const [isPolicyOpen, setIsPolicyOpen] = useState(defaultPolicyOpen)
  const hasFixedPolicy = fixedPolicy != null
  const [policies, setPolicies] = useState<PublicCancellationPolicy[]>([])
  const [isPolicyLoading, setIsPolicyLoading] = useState(false)
  const [policyLoadError, setPolicyLoadError] = useState(false)
  const currentOrganizationSlug = organizationSlug || getOrganizationSlugFromPath()

  const { notices, isLoading } = useBookingNotices({ mode, storeId, hasPreReading, organizationSlug: currentOrganizationSlug })

  // 展開された時だけ、現在の組織・店舗に公開されているポリシーを取得する。
  // 店舗未確定（storeId=null）のときは全店舗分を取らず、正規ページへ誘導するだけにする。
  const policyStoreIds = storeIds && storeIds.length > 0 ? storeIds : storeId ? [storeId] : []
  const policyStoreKey = policyStoreIds.join(',')
  useEffect(() => {
    if (!isPolicyOpen || hasFixedPolicy) return
    const ids = policyStoreKey ? policyStoreKey.split(',') : []
    if (ids.length === 0) {
      setPolicies([])
      setPolicyLoadError(false)
      setIsPolicyLoading(false)
      return
    }

    let active = true
    const fetchPolicies = async () => {
      setIsPolicyLoading(true)
      setPolicyLoadError(false)
      try {
        if (!currentOrganizationSlug) {
          if (active) setPolicies([])
          return
        }
        const lists = await Promise.all(ids.map(id => fetchPublicCancellationPolicies({
          organizationSlug: currentOrganizationSlug,
          storeId: id,
          eventId,
          scenarioMasterId,
        })))
        // 同じ店舗の規定は 1 回だけ出す
        const seen = new Set<string>()
        const merged = lists.flat().filter(p => {
          const key = p.store_id
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
        if (active) setPolicies(merged)
      } catch (error) {
        logger.error('予約画面のキャンセルポリシー取得に失敗:', error)
        if (active) {
          setPolicies([])
          setPolicyLoadError(true)
        }
      } finally {
        if (active) setIsPolicyLoading(false)
      }
    }

    void fetchPolicies()
    return () => { active = false }
  }, [isPolicyOpen, hasFixedPolicy, policyStoreKey, currentOrganizationSlug, eventId, scenarioMasterId])

  return (
    <div>
      <h3 className="mb-1.5 ts-label">
        注意事項
        <span className="ml-2 text-xs text-amber-600 font-normal">※必ずご確認ください</span>
      </h3>
      <Card>
        <CardContent className="p-3 space-y-3">
          {isLoading ? (
            <div className="flex items-center justify-center py-1">
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
            </div>
          ) : notices.length > 0 && (
            <ul className="space-y-1 text-xs text-muted-foreground mb-2">
              {notices.map((notice) => (
                <li key={notice.id}>• {notice.content}</li>
              ))}
            </ul>
          )}

          {!hidePolicy && (
          <div className={notices.length > 0 ? 'border-t pt-3' : undefined}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                aria-expanded={isPolicyOpen}
                onClick={() => setIsPolicyOpen(open => !open)}
                className="inline-flex w-full items-center justify-between gap-2 border px-3 py-2 text-left ts-body font-medium hover:bg-muted/40 sm:w-auto"
              >
                キャンセルポリシーを確認
                <ChevronDown
                  className={`h-4 w-4 shrink-0 transition-transform ${isPolicyOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <CancellationPolicyLink
                organizationSlug={currentOrganizationSlug}
                storeId={storeId}
                className="inline-flex items-center gap-1 ts-muted underline"
              >
                公開ページで確認
              </CancellationPolicyLink>
            </div>

            {isPolicyOpen && (
              <div className="mt-3 space-y-3">
                {hasFixedPolicy ? fixedPolicy : policyStoreIds.length === 0 ? (
                  <p className="border border-blue-200 bg-blue-50 p-3 ts-body text-blue-900">
                    店舗が決まっていません。「公開ページで確認」から店舗別にご確認ください。
                  </p>
                ) : isPolicyLoading ? (
                  <div className="flex items-center justify-center gap-2 py-6 ts-body text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    キャンセルポリシーを読み込み中...
                  </div>
                ) : policyLoadError ? (
                  <p className="border border-destructive/40 bg-destructive/5 p-3 ts-body">
                    キャンセルポリシーを取得できませんでした。公開ページからご確認ください。
                  </p>
                ) : policies.length === 0 ? (
                  <p className="border bg-muted/20 p-3 ts-body text-muted-foreground">
                    公開中のキャンセルポリシーはありません。店舗へお問い合わせください。
                  </p>
                ) : (
                  policies.map(policy => (
                    <CancellationPolicyView key={policy.store_id} policy={policy} />
                  ))
                )}
              </div>
            )}
          </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
})
