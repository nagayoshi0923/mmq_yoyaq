import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { PrivateScenarioGrid } from '@/components/private-booking/PrivateScenarioGrid'
import { saveScrollPositionForCurrentUrl } from '@/hooks/useScrollRestoration'
import { featuredPrivateIds, fetchOrgPrivateScenarios, sortForPicker } from '@/pages/PrivateBookingStart/orgPrivateScenarios'
import { privateScenarioTabPath } from '@/pages/PrivateBookingStart/paths'

/**
 * 組織トップ「公演スケジュール」の「貸切で遊ぶ」タブの中身（えいきち 2026-12-09「このタブのまま作品検索できるべき」）。
 * ① この組織の貸切できる作品を選ぶ（初期は人気の作品だけ＋作品名で探す）→ ② 作品ページの貸切タブで店舗と日付ごとの空き。
 * 別の組織には切り替えない（組織トップから入った流れはこの組織の中だけ）。
 */
export function OrgPrivatePicker({ organizationId, slug }: { organizationId: string | null; slug: string }) {
  const navigate = useNavigate()
  const { data, isLoading, isError } = useQuery({
    queryKey: ['org-top-private-scenarios', organizationId],
    enabled: Boolean(organizationId),
    queryFn: () => fetchOrgPrivateScenarios(organizationId!),
    staleTime: 5 * 60_000,
  })
  const featured = useMemo(() => featuredPrivateIds(data ?? []), [data])
  const scenarios = useMemo(() => sortForPicker(data ?? [], featured), [data, featured])

  if (isError) return <p className="py-4 text-center text-sm text-muted-foreground">作品の一覧を読み込めませんでした。時間をおいて開き直してください。</p>
  return (
    <PrivateScenarioGrid
      scenarios={scenarios}
      loading={isLoading || !organizationId}
      featuredIds={featured}
      pathFor={(s) => privateScenarioTabPath(slug, s)}
      onOpen={(s) => {
        saveScrollPositionForCurrentUrl()
        navigate(privateScenarioTabPath(slug, s))
      }}
    />
  )
}
