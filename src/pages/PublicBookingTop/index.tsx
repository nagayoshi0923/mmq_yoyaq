/**
 * 店舗（組織）の予約サイトトップ
 * @path /{organizationSlug}
 *
 * 2026-10 刷新（社長承認の見本 Top.dc.html）: 上の帯 → 残りわずか → 友だちと貸切で遊ぶ → 空いている公演を探す → 作品から探す → はじめての方へ
 * （残りわずかを探す枠の上へ: 2026-10-12 社長指示。貸切を残りわずかの直後へ: 2026-10-13 社長指示）。
 * 「空いている公演を探す」のチップ: 今週・来週・今月は日付順のカード、カレンダー・リストは元の部品（2026-10-12 社長決定。見た目だけ新トップに合わせた）。旧 /{org}/calendar・/list はそれぞれのチップで開く。
 * 初期選択は「今月」で、該当する作品カードは全部並べる（2026-10-13 社長指示）。
 * 方針: docs/product-spec/トップページ刷新_2026-10.md
 * 2026-10-23（QW-20261023-001）: 残りわずかの直後に「新作一覧」、上の帯に「カタログ」（その組織の /{org}/catalog）。
 * 2026-12-09 えいきち「MMQトップと組織トップの情報の出しわけは新UIのがいい」: 見た目は本番のまま、並びを新UIの形に
 * （残りわずか → 新作 → 公演スケジュール（公演に参加する／貸切で遊ぶ、日付順。カレンダー・リストは置かない） → 貸切 → はじめての方へ）。
 * 作品から探すの枠は置かない（作品は上の帯の「カタログ」から）。
 * 2027-01-01: 消えていたカレンダー・リストと「体験済みを非表示」を公演スケジュールの中に戻した（?view=calendar・list、旧 /calendar・/list もそれで開く）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { UnreviewedSiteNotice } from '@/components/public-top/UnreviewedSiteNotice'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { logger } from '@/utils/logger'
import { Header } from '@/components/layout/Header'
import { NavigationBar } from '@/components/layout/NavigationBar'
import { Footer } from '@/components/layout/Footer'
import { useAuth } from '@/contexts/AuthContext'
import { useOrganization } from '@/hooks/useOrganization'
import { BOOKING_THEME } from '@/lib/theme'
import { usePageMeta } from '@/hooks/usePageMeta'
import { orgBookingDescription, orgBookingTitle } from '@/lib/seo'
import { saveScrollPositionForCurrentUrl } from '@/hooks/useScrollRestoration'
import { useReportRouteScrollRestoration } from '@/contexts/RouteScrollRestorationContext'
import { autoOrganizationTagline } from '@/lib/publicStoreName'
import { nearlyFullPerformances, todayJst } from '@/lib/publicPerformanceSearch'
import { FirstTimeSection, PrivateBookingSection } from '@/components/public-top/InfoSections'
import { privateGuidePath } from '@/pages/static/guide/privateGuidePath'
import { OrgPrivatePicker } from './components/top/OrgPrivatePicker'
import { PRIVATE_WORK_PARAM } from './components/top/privateWorkParam'
import { usePerformanceSearchParams } from '@/components/public-top/usePerformanceSearchParams'
import { NearlyFullStrip } from '@/components/public-top/NearlyFullStrip'
import { NewArrivalsSection, type NewArrivalItem } from '@/components/public-top/NewArrivalsSection'
import { buildOrgBrowseScenarios, orgNewArrivalPicks } from '@/components/public-top/newArrivalsSource'
import { newArrivalsPath } from '@/pages/NewArrivals/paths'
import { fetchPrivateBookingData, fetchPrivateBookingDays, isPrivateBookingCandidate, orgPrivateBookingPath } from '@/components/public-top/privateBookingStatus'
import { TopHero } from '@/components/public-top/TopHero'
import type { BrowseScenario } from '@/components/public-top/ScenarioBrowseSection'
import { useScenarioMarks } from '@/components/public-top/useScenarioMarks'
import { indexUpcoming, withFirstEventPath, type ScenarioCardData, type ScenarioCardMeta, type ScenarioCardSource } from '@/components/public-top/scenarioCards'
import { useBookingData } from './hooks/useBookingData'
import { useExtraBookingMonths } from './hooks/useExtraBookingMonths'
import { browseLimits, defaultBookingRangeEnd, extraMonthsToLoad, monthLoadStatus, requiredUntil, uniqueById } from './utils/bookingRange'
import { useStoreTopPerformances } from './hooks/useStoreTopPerformances'
import { useNewArrivalNextEvents } from './hooks/useNewArrivalNextEvents'
import { newArrivalPerformances } from '@/components/public-top/newArrivalNextEvents'
import { nextEventsNote } from '@/components/public-top/newArrivalNextNote'
import { OrgScheduleSection, type ScheduleTab } from './components/top/OrgScheduleSection'
import { ClassicCalendar, ClassicList } from './components/top/ClassicViews'
import { scheduleUntil } from './components/top/scheduleRange'

const DEFAULT_HERO_COLOR = '#1f2a2e'

interface PublicBookingTopProps {
  /** 旧 3 タブ時代の受け口（作品カードは URL で開くので使わない） */
  onScenarioSelect?: (scenarioId: string) => void
  organizationSlug?: string
}

function useNowMs(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(t)
  }, [])
  return now
}

export function PublicBookingTop({ organizationSlug }: PublicBookingTopProps) {
  const { isStaff, user } = useAuth()
  const { organization: viewerOrganization } = useOrganization()
  const navigate = useNavigate()
  const location = useLocation()
  const slug = organizationSlug ?? ''
  const nowMs = useNowMs()
  const today = todayJst(new Date(nowMs))

  const {
    scenarios,
    allEvents,
    blockedSlots,
    stores,
    privateBookingDeadlineDays,
    isLoading,
    isFetching,
    loadData,
    organizationNotFound,
    organizationId,
    organizationName,
    organizationHeaderImageUrl,
    organizationPublicBookingHeroDescription,
    organizationThemeColor,
    organizationBookingSiteStatus,
    loadedUntil = defaultBookingRangeEnd(today),
    latestPublicDate = null,
    latestPublicDateError = false,
    scenarioRows = null,
    limitState = 'ready',
    fetchedThisVisit = true,
  } = useBookingData(organizationSlug)

  const { state: search, update: updateSearch } = usePerformanceSearchParams()
  // 「もっと見る」の回数 + 1（今日から windows × 30 日のカード。URL の ?more= に持ち、戻ったときも同じ期間）
  const cardWindows = search.windows
  const limits = useMemo(
    () => browseLimits(today, defaultBookingRangeEnd(today), latestPublicDate, latestPublicDateError),
    [today, latestPublicDate, latestPublicDateError],
  )
  // 公演スケジュールは今日から 2 週間（「もっと見る」で 30 日ずつ足す。新UIと同じ）
  const scheduleRange = useMemo(() => ({ from: today, to: scheduleUntil(today, cardWindows) }), [today, cardWindows])
  // カレンダー・リストで表示中の月（YYYY-MM）。最初の 3 か月より先なら、その月の公演を月ごとに読む
  const [visibleMonth, setVisibleMonth] = useState<string | null>(null)
  const onVisibleMonthChange = useCallback((month: Date) => {
    setVisibleMonth(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`)
  }, [])
  const until = requiredUntil({
    cardsUntil: search.view === 'cards' ? scheduleRange.to : null,
    visibleMonth: search.view === 'cards' ? null : visibleMonth,
    lastMonth: limits.lastMonth,
  })
  const extraMonths = useMemo(() => extraMonthsToLoad(loadedUntil, until), [loadedUntil, until])
  const extra = useExtraBookingMonths({ organizationId, months: extraMonths, today, scenarioRows, stores })
  // 同じ公演が最初の取得と月ごとの取得の両方に入っても 1 件にする（id で一意）
  const mergedEvents = useMemo(() => uniqueById(allEvents, extra.events), [allEvents, extra.events])
  const mergedBlocked = useMemo(() => uniqueById(blockedSlots, extra.blocked), [blockedSlots, extra.blocked])
  const monthKey = (month: Date) => `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`
  const monthStatus = useCallback((month: Date) => {
    return monthLoadStatus(monthKey(month), loadedUntil, limits.lastMonth, extra.statusOf, limitState)
  }, [loadedUntil, extra, limits.lastMonth, limitState])
  // 上限より先の月の「読み込めませんでした」は、今回の取得（上限を含む）からやり直す。それ以外は月ごとの取得をやり直す
  const onRetryMonth = useCallback((month: Date) => {
    if (monthKey(month) > limits.lastMonth && limitState === 'error') { void loadData(); return }
    extra.retry(monthKey(month))
  }, [extra, limits.lastMonth, limitState, loadData])
  const [lmY, lmM] = limits.lastMonth.split('-').map(Number)
  const lastMonthDate = useMemo(() => new Date(lmY, lmM - 1, 1), [lmY, lmM]) // jst-ignore（カレンダーの月）
  // カードの期間のうち、まだ読めていない月の状態（読み込み中・読めなかった）
  const cardsExtraState = extraMonths.some((m) => extra.status.get(m) === 'error') ? 'error' as const
    : extraMonths.some((m) => extra.status.get(m) !== 'ready') ? 'loading' as const : 'ready' as const
  const { performances, storeOptions, nextDates } = useStoreTopPerformances({
    allEvents: mergedEvents, stores, organizationId, organizationSlug: slug, organizationName, nowMs,
  })
  const nearlyFull = useMemo(() => nearlyFullPerformances(performances, nowMs), [performances, nowMs])
  // 作品カード（本番の見た目）の材料: 作品ごとの今後の公演と、作者・おすすめ・遊びたい数・リリース日
  const cardSource = useMemo<ScenarioCardSource>(() => {
    const meta = new Map<string, ScenarioCardMeta>(scenarios.map((s) => [s.scenario_id, s]))
    return { upcoming: indexUpcoming(performances, nowMs), meta: (id) => meta.get(id) }
  }, [scenarios, performances, nowMs])

  const tagline = useMemo(
    () => organizationPublicBookingHeroDescription?.trim() || autoOrganizationTagline(stores),
    [organizationPublicBookingHeroDescription, stores],
  )
  const primaryColor = BOOKING_THEME.primary
  const { marks, dialog: marksDialog } = useScenarioMarks()

  usePageMeta({
    title: organizationName ? orgBookingTitle(organizationName) : 'マーダーミステリー予約 | MMQ',
    description: organizationName ? orgBookingDescription(organizationName) : tagline,
    canonicalPath: organizationSlug ? `/${organizationSlug}` : '/',
  })
  // 「もっと見る」・月送りで読み足す月が揃うまで、戻ったときのスクロール位置を戻さない（先に戻すと後から伸びてずれる）
  const extraPending = extraMonths.some((m) => extra.statusOf(m) === 'loading')
  useReportRouteScrollRestoration('public-booking-top', { isLoading: isLoading || extraPending, isFetching })

  useEffect(() => {
    loadData().catch((error) => logger.error('PublicBookingTop データ取得エラー:', error))
  }, [loadData])

  // 旧 3 タブの URL: /calendar はカレンダー、/list はリスト（時間割）、/private-booking は貸切の区画へ
  const legacySub = location.pathname.match(/^\/[^/]+\/(calendar|list|private-booking)\/?$/)?.[1]
  useEffect(() => {
    if (!legacySub || !slug) return
    if (legacySub === 'private-booking') {
      navigate(`/${slug}`, { replace: true })
      window.setTimeout(() => document.getElementById('private-booking')?.scrollIntoView({ behavior: 'smooth' }), 300)
      return
    }
    // カレンダー・リストは公演スケジュールの中のカレンダー・リストで開く
    navigate(`/${slug}?view=${legacySub}`, { replace: true })
    window.setTimeout(() => document.getElementById('search')?.scrollIntoView({ behavior: 'smooth' }), 300)
  }, [legacySub, slug, navigate])

  const scrollTo = useCallback((id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  // 公演スケジュールの「公演に参加する／貸切で遊ぶ」（貸切の区画と同じ案内を 2 回出さないため親で持つ）
  // ?work=（貸切で遊ぶで選んだ作品）や ?tab=private（ログインの入口から戻った）なら貸切のタブで開く
  const privateFromUrl = (() => { const q = new URLSearchParams(location.search); return !!q.get(PRIVATE_WORK_PARAM) || q.get('tab') === 'private' })()
  const [scheduleTab, setScheduleTab] = useState<ScheduleTab>(privateFromUrl ? 'private' : 'public')
  useEffect(() => {
    if (privateFromUrl) setScheduleTab('private')
  }, [privateFromUrl])
  // アドレスで作品が決まった状態で開いたときは、公演スケジュールの欄まで送る
  const openedWithWorkRef = useRef(privateFromUrl)
  useEffect(() => {
    if (!openedWithWorkRef.current || isLoading) return
    openedWithWorkRef.current = false
    window.setTimeout(() => document.getElementById('search')?.scrollIntoView({ block: 'start' }), 300)
  }, [isLoading])
  // 公演スケジュールは満席の回も薄く残す（既定は全部。空席ありで絞れる）
  const [onlyAvailable, setOnlyAvailable] = useState(false)
  // 体験済みを非表示（日付順・カレンダー・リストで共通。ログイン中だけ効く）
  const [hidePlayed, setHidePlayed] = useState(false)
  // 元のカレンダー・リストの店舗・満席を非表示（両方で共通にし、切り替えても保つ）
  const [classicStoreIds, setClassicStoreIds] = useState<string[]>([])
  const [hideSoldOut, setHideSoldOut] = useState(false)
  // 元のカレンダー・リストで公演を押したとき（元のまま作品ページへ）
  const openScenario = useCallback((slugOrId: string) => {
    saveScrollPositionForCurrentUrl()
    navigate(`/${slug}/scenario/${slugOrId}`)
  }, [navigate, slug])
  const openPath = useCallback((path: string) => {
    saveScrollPositionForCurrentUrl()
    navigate(path)
  }, [navigate])

  const openCard = useCallback((card: ScenarioCardData) => {
    saveScrollPositionForCurrentUrl()
    navigate(card.path)
  }, [navigate])

  const browseScenarios = useMemo<BrowseScenario[]>(
    () => buildOrgBrowseScenarios({ scenarios, slug, organizationId, upcoming: cardSource.upcoming, nextDates }),
    [scenarios, nextDates, slug, cardSource, organizationId],
  )

  // 新作一覧: この組織の公開作品を、リリース日（無ければ掲載登録日）から 90 日以内のものだけ新しい順に。新作タグでは絞らない
  const newArrivalPicks = useMemo(() => orgNewArrivalPicks(scenarios, browseScenarios, today), [scenarios, browseScenarios, today])
  // 新作のカードの次回公演は、最初の 3 か月より先でも作品ごとに次の 1〜2 件を読んで出す（検索・カレンダーの公演には足さない。2026-10-26 社長報告）
  const newArrivalIds = useMemo(() => newArrivalPicks.map(({ item }) => item.id), [newArrivalPicks])
  const newArrivalNextQuery = useNewArrivalNextEvents({ organizationId, scenarioIds: newArrivalIds, today, scenarioRows, stores })
  const newArrivalNextEvents = newArrivalNextQuery.events
  const { performances: newArrivalNext } = useStoreTopPerformances({
    allEvents: newArrivalNextEvents, stores, organizationId, organizationSlug: slug, organizationName, nowMs,
  })
  const newArrivalCards = useMemo(() => {
    const ids = new Set(newArrivalIds)
    // 再訪で取り直した情報だけ（最初の取得はこの訪問で取り直せたときだけ・読み足した月は使わない。点検 R1247-A）
    const list = newArrivalPerformances({ base: performances, baseFresh: fetchedThisVisit, loadedUntil, next: newArrivalNext })
    const upcoming = indexUpcoming(list, nowMs)
    return new Map(buildOrgBrowseScenarios({ scenarios: scenarios.filter((s) => ids.has(s.scenario_id)), slug, organizationId, upcoming, nextDates })
      .map((b) => [b.id, withFirstEventPath(b.card, list)]))
  }, [newArrivalIds, performances, fetchedThisVisit, loadedUntil, newArrivalNext, nowMs, scenarios, slug, organizationId, nextDates])

  // 新作一覧のカードの「貸切受付中」（この組織で日程の相談を始められるか。既存の判定・値だけ。読めない間は出さない）
  const storeIdsKey = stores.map((s) => s.id).join(',')
  const { data: privateData } = useQuery({
    queryKey: ['public-top-private-booking', organizationId, storeIdsKey],
    enabled: Boolean(organizationId) && !isLoading,
    queryFn: () => fetchPrivateBookingData([organizationId!], storeIdsKey ? storeIdsKey.split(',') : []),
    staleTime: 5 * 60_000,
  })
  const dayPairs = useMemo(() => (organizationId ? newArrivalPicks
    .filter(({ item }) => isPrivateBookingCandidate(privateData, organizationId, item.id, item.scenario, today))
    .map(({ item }) => ({ organizationId, scenarioId: item.id })) : []), [newArrivalPicks, privateData, organizationId, today])
  const { data: privateDays } = useQuery({
    // 組織・作品・今日で分ける（同じ作品 ID でも組織ごとに日数が違う。Codex 指摘 2026-10-24）
    queryKey: ['private-booking-days', today, dayPairs.map((p) => `${p.organizationId}:${p.scenarioId}`).join(',')],
    enabled: dayPairs.length > 0,
    queryFn: () => fetchPrivateBookingDays(dayPairs),
    staleTime: 5 * 60_000,
  })
  const newArrivals = useMemo<NewArrivalItem[]>(() => newArrivalPicks.map(({ item, date }) => {
    const path = organizationId && slug
      ? orgPrivateBookingPath(privateData, privateDays, { id: organizationId, slug }, { id: item.id, slug: item.scenario.scenario_slug, available_from: item.scenario.available_from, available_until: item.scenario.available_until }, isLoading ? null : stores, today)
      : null
    const card = { ...(newArrivalCards.get(item.id) ?? item.card), private_booking_path: path }
    return { card, date, ...nextEventsNote(card, newArrivalNextQuery.stateOf(item.id), () => newArrivalNextQuery.retry(item.id)) }
  }), [newArrivalPicks, newArrivalCards, newArrivalNextQuery, privateData, privateDays, organizationId, slug, stores, isLoading, today])

  // 承認前（none / pending）の店のページはお客様にも見せ、MMQ運営の確認前だと分かる帯を出す（MMQトップ・作品一覧などには載らない。2027-01-03 えいきち決定）。
  // 運営が公開を止めた店（suspended）は、その組織のスタッフと MMQ 運営だけが確認できる
  const bookingSiteUnreviewed = organizationBookingSiteStatus === 'none' || organizationBookingSiteStatus === 'pending'
  const bookingSiteSuspended = organizationBookingSiteStatus === 'suspended'
  const viewerIsOperator = user?.role === 'license_admin' || (user?.role === 'admin' && !!viewerOrganization?.is_license_manager)
  const canPreviewBookingSite = isStaff && (viewerIsOperator || (!!organizationId && viewerOrganization?.id === organizationId))

  if (bookingSiteSuspended && !canPreviewBookingSite) {
    return (
      <div className="booking-shell min-h-screen bg-background">
        <Header />
        <div className="container mx-auto max-w-7xl px-4 py-16 text-center md:px-6">
          <h1 className="mb-4 text-2xl font-bold">{organizationName ? `${organizationName}の予約サイトは公開を停止しています` : 'この予約サイトは公開を停止しています'}</h1>
          <p className="mb-8 text-muted-foreground">ご予約済みの方は、店舗へ直接お問い合わせください。</p>
          <a href="/" className={`inline-flex items-center justify-center px-6 py-3 transition-colors ${BOOKING_THEME.classes.button}`}>
            MMQトップページへ
          </a>
        </div>
      </div>
    )
  }

  if (organizationNotFound) {
    return (
      <div className="booking-shell min-h-screen bg-background">
        <Header />
        <div className="container mx-auto max-w-7xl px-4 py-16 text-center md:px-6">
          <h1 className="mb-4 text-2xl font-bold">ページが見つかりません</h1>
          <p className="mb-8 text-muted-foreground">指定されたページは存在しないか、現在利用できません。</p>
          <a href="/" className={`inline-flex items-center justify-center px-6 py-3 transition-colors ${BOOKING_THEME.classes.button}`}>
            MMQトップページへ
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="booking-shell min-h-screen bg-muted/40">
      <Header />
      {isStaff && <NavigationBar currentPage={organizationSlug ? `booking/${organizationSlug}` : 'customer-booking'} />}
      {(bookingSiteUnreviewed || bookingSiteSuspended) && (
        <UnreviewedSiteNotice status={organizationBookingSiteStatus} forStaff={canPreviewBookingSite} />
      )}

      <TopHero
        name={organizationName || (isLoading ? '' : 'MMQ')}
        tagline={isLoading && stores.length === 0 ? '' : tagline}
        backgroundColor={organizationThemeColor || DEFAULT_HERO_COLOR}
        headerImageUrl={organizationHeaderImageUrl}
        onFirstTime={() => navigate('/guide')}
        onAccess={() => scrollTo('store-access')}
        onPrivate={() => { setScheduleTab('private'); scrollTo('search') }}
        catalogPath={slug ? `/${slug}/catalog` : '/scenario'}
      />

      <main className="mx-auto max-w-4xl space-y-3 px-3.5 py-3 sm:px-4 md:py-5">
        <NearlyFullStrip performances={nearlyFull} source={cardSource} marks={marks} onOpen={openCard} />
        <NewArrivalsSection
          items={newArrivals}
          lead="この組織で遊べる、新しく掲載された作品"
          allPath={newArrivalsPath(slug || null)}
          marks={marks}
          onOpen={openCard}
        />
        <OrgScheduleSection
          organizationName={organizationName ?? ''}
          performances={performances}
          isLoading={isLoading}
          storeOptions={storeOptions}
          storeIds={search.storeIds}
          onStoreIdsChange={(storeIds) => updateSearch({ storeIds })}
          onlyAvailable={onlyAvailable}
          onOnlyAvailableChange={setOnlyAvailable}
          range={scheduleRange}
          nowMs={nowMs}
          primaryColor={primaryColor}
          onMore={limits.moreUntil && scheduleRange.to < limits.moreUntil ? () => updateSearch({ windows: cardWindows + 1 }) : undefined}
          extraState={cardsExtraState}
          onRetryExtra={() => extraMonths.forEach((m) => { if (extra.status.get(m) === 'error') extra.retry(m) })}
          tab={scheduleTab}
          onTabChange={setScheduleTab}
          privateText="4〜8 人集まれば、好きな作品を好きな日に。候補日を出して、メンバーの都合を聞いて、店舗に申し込むまでサイトで完結します。"
          privatePicker={scheduleTab === 'private' ? <OrgPrivatePicker organizationId={organizationId ?? null} slug={slug} /> : null}
          privateGuidePath={privateGuidePath(slug)}
          onOpen={openPath}
          view={search.view}
          onViewChange={(view) => updateSearch({ view })}
          canHidePlayed={!!user && !!marks}
          hidePlayed={hidePlayed}
          onHidePlayedChange={setHidePlayed}
          playedScenarioIds={marks?.playedScenarioIds}
          classicView={scheduleTab === 'public' && search.view !== 'cards' ? (() => {
            const classicProps = {
              organizationId,
              allEvents: mergedEvents,
              blockedSlots: mergedBlocked,
              stores,
              storeOptions,
              scenarios,
              organizationSlug: slug,
              organizationName,
              privateBookingDeadlineDays,
              selectedStoreIds: classicStoreIds,
              onStoreIdsChange: setClassicStoreIds,
              hideSoldOut,
              onHideSoldOutChange: setHideSoldOut,
              hidePlayed,
              onHidePlayedChange: setHidePlayed,
              playedScenarioIds: marks?.playedScenarioIds,
              primaryColor,
              onCardClick: openScenario,
              lastMonth: lastMonthDate,
              limitReady: limitState === 'ready',
              onVisibleMonthChange,
              monthStatus,
              onRetryMonth,
            }
            return search.view === 'calendar' ? <ClassicCalendar {...classicProps} /> : <ClassicList {...classicProps} />
          })() : null}
        />
        {/* 公演スケジュールで「貸切で遊ぶ」を選んでいるときは同じ案内がすぐ上にあるので出さない */}
        {scheduleTab === 'public' && (
          <PrivateBookingSection
            text="4〜8 人集まれば、好きな作品を好きな日に。候補日を出して、メンバーの都合を聞いて、店舗に申し込むまでサイトで完結します。"
            scenariosPath={`/${slug}/private-booking-select`}
            guidePath={privateGuidePath(slug)}
            primaryColor={primaryColor}
          />
        )}
        <FirstTimeSection faqPath={slug ? `/${slug}/faq` : '/faq'} />
      </main>

      <Footer organizationSlug={organizationSlug} organizationName={organizationName ?? undefined} stores={stores} />
      {marksDialog}
    </div>
  )
}
