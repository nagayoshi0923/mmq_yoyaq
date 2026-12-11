import { lazy, Suspense, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { PrivateScenarioGrid } from '@/components/private-booking/PrivateScenarioGrid'
import { featuredPrivateIds, fetchOrgPrivateScenarios, sortForPicker } from '@/pages/PrivateBookingStart/orgPrivateScenarios'
import { PRIVATE_WORK_PARAM, privateWorkPath } from './privateWorkParam'


/** 作品を選んだときだけ読む（作品ページの貸切の部品は重いので、トップの最初の読み込みに入れない） */
const OrgPrivateWorkPanel = lazy(() => import('./OrgPrivateWorkPanel').then((m) => ({ default: m.OrgPrivateWorkPanel })))

function scrollToSchedule() {
  window.setTimeout(() => {
    const el = document.getElementById('search')
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, 0)
}

/**
 * 組織トップ「公演スケジュール」の「貸切で遊ぶ」タブの中身（えいきち 2026-12-09「このタブのまま作品検索できるべき」）。
 * ① この組織の貸切できる作品を選ぶ（初期は人気の作品だけ＋作品名で探す）→ ② このタブの中で、その作品の店舗と日付ごとの空き（OrgPrivateWorkPanel）。
 * 選んだ作品は ?work= に入れる（えいきち 2026-12-09 OK）。別の組織には切り替えない（組織トップから入った流れはこの組織の中だけ）。
 */
export function OrgPrivatePicker({ organizationId, slug }: { organizationId: string | null; slug: string }) {
  const [params, setParams] = useSearchParams()
  const workId = params.get(PRIVATE_WORK_PARAM)
  const { data, isLoading, isError } = useQuery({
    queryKey: ['org-top-private-scenarios', organizationId],
    enabled: Boolean(organizationId),
    queryFn: () => fetchOrgPrivateScenarios(organizationId!),
    staleTime: 5 * 60_000,
  })
  const featured = useMemo(() => featuredPrivateIds(data ?? []), [data])
  const scenarios = useMemo(() => sortForPicker(data ?? [], featured), [data, featured])

  const setWork = (id: string | null) => {
    setParams((prev) => {
      const p = new URLSearchParams(prev)
      if (id) p.set(PRIVATE_WORK_PARAM, id); else p.delete(PRIVATE_WORK_PARAM)
      p.delete('tab')
      return p
    })
    scrollToSchedule()
  }

  if (workId) {
    return (
      <Suspense fallback={<div className="h-64 animate-pulse rounded-md bg-muted" aria-busy="true" />}>
        <OrgPrivateWorkPanel key={workId} workId={workId} slug={slug} onChangeWork={() => setWork(null)} />
      </Suspense>
    )
  }
  if (isError) return <p className="py-4 text-center text-sm text-muted-foreground">作品の一覧を読み込めませんでした。時間をおいて開き直してください。</p>
  return (
    <PrivateScenarioGrid
      scenarios={scenarios}
      loading={isLoading || !organizationId}
      featuredIds={featured}
      pathFor={(s) => privateWorkPath(slug, s.slug || s.id)}
      onOpen={(s) => setWork(s.slug || s.id)}
    />
  )
}
