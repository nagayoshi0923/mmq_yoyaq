import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { ScenarioBrowseSection, type BrowseScenario } from './ScenarioBrowseSection'

const sc = (id: string, genres: string[]): BrowseScenario => ({
  id, title: id, author: '', genres, player_count_min: 4, player_count_max: 6, is_new: genres.includes('新作'), is_popular: true, next_date: null,
  card: { scenario_id: id, title: id } as unknown as BrowseScenario['card'],
})

describe('作品から探す（細い帯・えいきち 2026-12-09）', () => {
  it('作品カードは出さず、検索欄とカタログへのジャンルのタグだけ', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ScenarioBrowseSection compact scenarios={[sc('a', ['新作', 'ホラー']), sc('b', ['ホラー'])]} catalogPath="/qw/catalog" primaryColor="#003437" onOpen={() => {}} />
      </MemoryRouter>,
    )
    expect(html).toContain('作品名・作者で検索')
    expect(html).not.toContain('すべての作品を見る')
    expect(html).toContain('href="/qw/catalog?genre=%E3%83%9B%E3%83%A9%E3%83%BC"')
    expect(html).toContain('href="/qw/catalog?genre=%E6%96%B0%E4%BD%9C"')
    // カタログで絞れない「人気」「人数」は出さない
    expect(html).not.toContain('>人気<')
    expect(html).not.toContain('4 人')
  })
})
