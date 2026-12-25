import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { StorePicker, STORE_PILL_LIMIT, type StoreOption } from './StorePicker'

const stores = (n: number): StoreOption[] => Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}`, label: `店${i + 1}` }))
const render = (options: StoreOption[], value: string[] = []) =>
  renderToStaticMarkup(<StorePicker options={options} value={value} onChange={() => {}} primaryColor="#003437" />)

describe('StorePicker（10店舗まではピル・えいきち 2026-12-09）', () => {
  it(`${STORE_PILL_LIMIT}店舗まではピルで全部並べ、何も選ばないときは「すべて」が選択中`, () => {
    const html = render(stores(STORE_PILL_LIMIT))
    expect(html).toContain('data-testid="store-pills"')
    const pills = [...html.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(.*?)<\/button>/g)]
    expect(pills.map((m) => m[2])).toEqual(['すべて', ...stores(STORE_PILL_LIMIT).map((s) => s.label)])
    expect(pills[0][1]).toBe('true')
  })

  it('選んだ店舗のピルが選択中になり「すべて」は外れる', () => {
    const html = render(stores(3), ['s2'])
    const pressed = [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>(.*?)<\/button>/g)].map((m) => m[1])
    expect(pressed).toEqual(['店2'])
  })

  it(`${STORE_PILL_LIMIT + 1}店舗以上は「店舗 すべて」の一覧を開く形`, () => {
    const html = render(stores(STORE_PILL_LIMIT + 1))
    expect(html).not.toContain('store-pills')
    expect(html).toContain('店舗 すべて')
  })
})
