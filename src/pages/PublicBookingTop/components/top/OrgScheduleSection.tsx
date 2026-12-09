import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronRight } from 'lucide-react'
import { ChipButton } from '@/components/public-top/ChipButton'
import { KeyVisualThumb } from '@/components/public-top/KeyVisualThumb'
import { SeatChips } from '@/components/public-top/SeatChips'
import { StorePicker, type StoreOption } from '@/components/public-top/StorePicker'
import { TopSection } from '@/components/public-top/TopSection'
import { comparePerformances, describeDateRange, isBookableNow, performanceDetailPath, type DateRange, type PublicPerformance } from '@/lib/publicPerformanceSearch'
import { formatJstWeekday } from '@/utils/jstDate'
import { isJapaneseHoliday } from '@/utils/japaneseHolidays'
import { cn } from '@/lib/utils'

export type ScheduleTab = 'public' | 'private'

/** 日付の帯の文字（「12月10日（木）」。時刻「14:00」と形を変えて見分けやすくする） */
function dateBandLabel(date: string): { day: string; weekday: string; tone: 'sat' | 'sun' | 'plain' } {
  const [, m, d] = date.split('-').map(Number)
  const weekday = formatJstWeekday(date)
  const tone = weekday === '日' || isJapaneseHoliday(date) ? 'sun' : weekday === '土' ? 'sat' : 'plain'
  return { day: `${m}月${d}日`, weekday, tone }
}

/** 貸切の色（本番の貸切の区画 TopSection tone="accent" と同じ紫） */
const PRIVATE_VIOLET = '#7c3aed'

interface OrgScheduleSectionProps {
  organizationName: string
  performances: PublicPerformance[]
  isLoading: boolean
  storeOptions: StoreOption[]
  storeIds: string[]
  onStoreIdsChange: (ids: string[]) => void
  onlyAvailable: boolean
  onOnlyAvailableChange: (v: boolean) => void
  /** 見せている期間（今日から 2 週間、もっと見るで 30 日ずつ） */
  range: DateRange
  nowMs: number
  primaryColor: string
  /** 「もっと先の公演を見る」（30 日足す）。無ければ出さない */
  onMore?: () => void
  extraState?: 'ready' | 'loading' | 'error'
  onRetryExtra?: () => void
  tab: ScheduleTab
  onTabChange: (tab: ScheduleTab) => void
  /** 貸切の切り替えの中身 */
  privateText: string
  privatePath: string
  privateGuidePath: string
  onOpen: (path: string) => void
}

/**
 * 組織トップ「公演スケジュール」（2026-12-09 えいきち: 新UIの出し分けを本番の見た目で）。
 * 上で「公演に参加する／貸切で遊ぶ」を切り替え、公演は日付ごとに「時刻・作品画像・作品名と店舗・残席」の行（満席は薄く残す）。
 * カレンダー・リストの切り替えは置かない（日付順の一覧で足りる。新UIと同じ）。
 */
export function OrgScheduleSection({
  organizationName, performances, isLoading, storeOptions, storeIds, onStoreIdsChange, onlyAvailable, onOnlyAvailableChange,
  range, nowMs, primaryColor, onMore, extraState = 'ready', onRetryExtra, tab, onTabChange,
  privateText, privatePath, privateGuidePath, onOpen,
}: OrgScheduleSectionProps) {
  const rows = useMemo(() => performances
    .filter((p) => p.date >= range.from && p.date <= range.to && isBookableNow(p, nowMs))
    .filter((p) => storeIds.length === 0 || (p.store_id != null && storeIds.includes(p.store_id)))
    .filter((p) => !onlyAvailable || p.available_seats > 0)
    .sort(comparePerformances), [performances, range, nowMs, storeIds, onlyAvailable])
  const byDate = useMemo(() => {
    const map = new Map<string, PublicPerformance[]>()
    rows.forEach((p) => { const a = map.get(p.date); if (a) a.push(p); else map.set(p.date, [p]) })
    return [...map.entries()]
  }, [rows])

  const tabs: Array<[ScheduleTab, string, string]> = [['public', '公演に参加する', primaryColor], ['private', '貸切で遊ぶ', PRIVATE_VIOLET]]

  return (
    <TopSection id="search" title="公演スケジュール" aside={organizationName ? `${organizationName}の全店舗・日付順` : '日付順'}>
      <div className="grid grid-cols-2 gap-1.5" role="tablist" aria-label="遊び方">
        {tabs.map(([key, label, color]) => {
          const selected = tab === key
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onTabChange(key)}
              className={cn('rounded-md bg-white px-3 py-2 text-sm', selected ? 'border-2 font-bold' : 'border border-input text-muted-foreground hover:bg-muted')}
              style={selected ? { borderColor: color, color } : undefined}
            >
              {label}
            </button>
          )
        })}
      </div>

      {tab === 'private' ? (
        <div className="mt-3 rounded-md border border-violet-200 bg-violet-50 p-3" data-testid="schedule-private">
          <p className="text-sm">{privateText}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link to={privatePath} className="inline-flex items-center justify-center rounded-md px-3 py-1.5 text-sm font-bold text-white hover:opacity-90" style={{ backgroundColor: PRIVATE_VIOLET }}>
              貸切できる作品を見る
            </Link>
            <Link to={privateGuidePath} className="inline-flex items-center justify-center rounded-md border border-input bg-white px-3 py-1.5 text-sm font-medium hover:bg-muted">
              貸切の流れ
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {storeOptions.length > 1 && (
              <StorePicker options={storeOptions} value={storeIds} onChange={onStoreIdsChange} primaryColor={primaryColor} />
            )}
            <ChipButton selected={onlyAvailable} tone="green" onClick={() => onOnlyAvailableChange(!onlyAvailable)}>
              {onlyAvailable && <Check className="h-3.5 w-3.5" aria-hidden />}空席あり
            </ChipButton>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {describeDateRange(range)} {onlyAvailable ? 'に空きのある公演' : 'の公演'}{' '}
            <b className="text-sm text-foreground">{isLoading && rows.length === 0 ? '…' : `${rows.length} 件`}</b>
          </p>

          {isLoading && rows.length === 0 ? (
            <div className="mt-2 space-y-1.5" aria-busy="true">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-12 animate-pulse rounded-md bg-muted" />)}</div>
          ) : byDate.length === 0 ? (
            <p className="mt-2 rounded-md bg-muted/50 p-4 text-center text-sm text-muted-foreground">条件に合う公演がありません。店舗や条件を変えるか、もっと先の公演を見てください。</p>
          ) : (
            <div className="mt-1" data-testid="schedule-list">
              {byDate.map(([date, list]) => (
                <div key={date} className="mt-3">
                  {(() => {
                    const band = dateBandLabel(date)
                    return (
                      <h3 className="flex items-baseline gap-1 rounded-sm bg-muted px-2.5 py-1.5 text-sm font-bold" data-testid="schedule-date">
                        <span>{band.day}</span>
                        <span className={cn(band.tone === 'sun' && 'text-red-600', band.tone === 'sat' && 'text-blue-600')}>（{band.weekday}）</span>
                      </h3>
                    )
                  })()}
                  <ul className="divide-y divide-border">
                    {list.map((p) => {
                      const full = p.available_seats <= 0
                      return (
                        <li key={p.id}>
                          <button
                            type="button"
                            onClick={() => onOpen(performanceDetailPath(p))}
                            className={cn('flex w-full items-center gap-2.5 py-2 text-left hover:bg-muted/50 sm:gap-3', full && 'text-muted-foreground')}
                          >
                            <span className="w-11 shrink-0 pl-1 text-sm tabular-nums text-foreground/75">{p.start_time.slice(0, 5)}</span>
                            <KeyVisualThumb src={p.key_visual_url} alt="" seed={p.scenario_id} width={64} className={cn('h-10 w-[30px] shrink-0 rounded-sm', full && 'opacity-50')} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-bold">{p.title}</span>
                              <span className="block truncate text-xs text-muted-foreground">{p.store_short_name ?? p.store_name}</span>
                            </span>
                            <SeatChips performance={p} className="shrink-0" />
                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
          {extraState === 'loading' && <p className="mt-2 text-sm text-muted-foreground" role="status">先の公演を読み込み中…</p>}
          {extraState === 'error' && (
            <p className="mt-2 text-sm text-destructive" role="alert">
              先の公演を読み込めませんでした。<button type="button" className="underline" onClick={onRetryExtra}>もう一度読み込む</button>
            </p>
          )}
          {onMore && (
            <div className="mt-3 flex justify-center">
              <ChipButton onClick={onMore} data-testid="schedule-more">もっと先の公演を見る</ChipButton>
            </div>
          )}
        </>
      )}
    </TopSection>
  )
}
