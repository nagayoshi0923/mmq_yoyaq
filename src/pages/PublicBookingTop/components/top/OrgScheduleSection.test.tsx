import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { PublicPerformance } from '@/lib/publicPerformanceSearch'
import { OrgScheduleSection, type ScheduleTab, type ScheduleView } from './OrgScheduleSection'

const NOW = new Date('2026-12-09T10:00:00+09:00').getTime()

function perf(over: Partial<PublicPerformance>): PublicPerformance {
  return {
    id: 'p1', date: '2026-12-10', start_time: '13:00', end_time: null, store_id: 's1', store_name: '高田馬場店', prefecture: null,
    organization_id: 'o1', organization_slug: 'queens-waltz', organization_name: 'クインズワルツ', scenario_id: 'sc1', scenario_slug: 'sc1',
    title: '作品A', key_visual_url: null, player_count_min: 6, player_count_max: 8, duration_minutes: 240, fee: 5000,
    available_seats: 3, current_participants: 5, reservation_deadline_hours: 0, genres: [], beginner_friendly: false,
    store_short_name: '馬場',
    ...over,
  }
}

function render(performances: PublicPerformance[], opts: { tab?: ScheduleTab; onlyAvailable?: boolean; storeIds?: string[]; view?: ScheduleView; withViews?: boolean; canHidePlayed?: boolean; hidePlayed?: boolean; played?: string[] } = {}): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <OrgScheduleSection
        organizationName="クインズワルツ"
        performances={performances}
        isLoading={false}
        storeOptions={[{ id: 's1', label: '馬場' }, { id: 's2', label: '大塚' }]}
        storeIds={opts.storeIds ?? []}
        onStoreIdsChange={() => {}}
        onlyAvailable={opts.onlyAvailable ?? false}
        onOnlyAvailableChange={() => {}}
        range={{ from: '2026-12-09', to: '2027-01-07' }}
        nowMs={NOW}
        primaryColor="#003437"
        tab={opts.tab ?? 'public'}
        onTabChange={() => {}}
        privateText="4〜8 人集まれば貸切で遊べます。"
        privatePicker={<div data-testid="picker-stub">作品選び</div>}
        privateGuidePath="/queens-waltz/guide/private"
        onOpen={() => {}}
        view={opts.view}
        onViewChange={opts.withViews ? () => {} : undefined}
        classicView={<div data-testid="classic-stub">元のカレンダー</div>}
        canHidePlayed={opts.canHidePlayed}
        hidePlayed={opts.hidePlayed}
        onHidePlayedChange={() => {}}
        playedScenarioIds={new Set(opts.played ?? [])}
      />
    </MemoryRouter>,
  )
}

describe('組織トップの公演スケジュール（本番の見た目・新UIの出し分け）', () => {
  it('日付ごとに時刻・作品名・短い店舗名・残席の行を日付順に並べ、満席の回も薄く残す。カレンダーの切り替えは無い', () => {
    const html = render([
      perf({ id: 'p2', date: '2026-12-11', start_time: '19:30', title: '作品B', available_seats: 0, store_id: 's2', store_short_name: '大塚' }),
      perf({}),
    ])
    expect(html).toContain('公演スケジュール')
    expect(html).toContain('クインズワルツの全店舗・日付順')
    expect(html.indexOf('作品A')).toBeLessThan(html.indexOf('作品B'))
    expect(html).toContain('12月10日')
    expect(html).toContain('（木）')
    expect(html).toContain('>13:00<')
    expect(html).toContain('>馬場<')
    expect(html).toContain('残3')
    expect(html).toContain('満席')
    expect(html).toContain('2 件')
    expect(html).not.toContain('カレンダー')
  })

  it('空席ありで満席の回を外し、店舗を選ぶとその店舗だけ。受付締切を過ぎた回は出さない', () => {
    const list = [perf({}), perf({ id: 'p2', title: '満席の回', available_seats: 0 }), perf({ id: 'p3', title: '大塚の回', store_id: 's2' }), perf({ id: 'p4', title: '締切済み', date: '2026-12-09', start_time: '09:00' })]
    expect(render(list, { onlyAvailable: true })).not.toContain('満席の回')
    expect(render(list, { storeIds: ['s1'] })).not.toContain('大塚の回')
    expect(render(list)).not.toContain('締切済み')
  })

  it('「貸切で遊ぶ」に切り替えると、公演の行の代わりにタブの中で作品を選べる（別の画面へ飛ばさない）', () => {
    const html = render([perf({})], { tab: 'private' })
    expect(html).toContain('data-testid="picker-stub"')
    expect(html).not.toContain('private-booking-select')
    expect(html).toContain('href="/queens-waltz/guide/private"')
    expect(html).not.toContain('作品A')
  })

  it('見方の切り替え（日付順・カレンダー・リスト）を出し、カレンダーを選ぶと元の部品を出す（2027-01-01 消えていたのを戻す）', () => {
    const cards = render([perf({})], { withViews: true })
    expect(cards).toContain('日付順')
    expect(cards).toContain('カレンダー')
    expect(cards).toContain('リスト')
    expect(cards).toContain('data-testid="schedule-list"')
    expect(cards).not.toContain('classic-stub')
    const cal = render([perf({})], { withViews: true, view: 'calendar' })
    expect(cal).toContain('data-testid="schedule-classic-calendar"')
    expect(cal).toContain('classic-stub')
    expect(cal).not.toContain('data-testid="schedule-list"')
  })

  it('ログイン中だけ「体験済みを非表示」を出し、選ぶと体験済みの作品の公演を外す', () => {
    const rows = [perf({}), perf({ id: 'p2', scenario_id: 'sc2', title: '作品B' })]
    expect(render(rows)).not.toContain('体験済みを非表示')
    const shown = render(rows, { canHidePlayed: true, played: ['sc1'] })
    expect(shown).toContain('体験済みを非表示')
    expect(shown).toContain('作品A')
    const hidden = render(rows, { canHidePlayed: true, hidePlayed: true, played: ['sc1'] })
    expect(hidden).not.toContain('作品A')
    expect(hidden).toContain('作品B')
  })
})
