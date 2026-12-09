// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('./OrgPrivateWorkPanel', () => ({
  OrgPrivateWorkPanel: ({ workId, onChangeWork }: { workId: string; onChangeWork: () => void }) => (
    <div data-testid="panel">{workId}<button type="button" onClick={onChangeWork}>作品を変える</button></div>
  ),
}))
vi.mock('@/pages/PrivateBookingStart/orgPrivateScenarios', async (orig) => ({
  ...(await orig<typeof import('@/pages/PrivateBookingStart/orgPrivateScenarios')>()),
  fetchOrgPrivateScenarios: vi.fn(async () => [
    { id: 'a', slug: 'akatuki', title: '紅月人魚', author: '', duration: 240, player_count_min: 8, player_count_max: 8, is_recommended: true },
  ]),
}))
vi.mock('@/lib/api', () => ({ scenarioApi: { getPublic: vi.fn() } }))
import { OrgPrivatePicker } from './OrgPrivatePicker'

let host: HTMLDivElement
let root: Root
let where = ''
function Where() { const l = useLocation(); where = l.pathname + l.search; return null }
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

const render = async (url: string) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => root.render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}><OrgPrivatePicker organizationId="org1" slug="queens-waltz" /><Where /></MemoryRouter>
    </QueryClientProvider>,
  ))
}

it('作品を押すと ?work= に入れてタブの中で空きを開き、「作品を変える」で一覧へ戻る（えいきち 2026-12-09）', async () => {
  await render('/queens-waltz')
  await vi.waitFor(() => expect(host.querySelector('[data-testid="private-scenario-grid"]')).not.toBeNull())
  await act(async () => (host.querySelector('[data-testid="private-scenario-grid"] a, [data-testid="private-scenario-grid"] [role="link"], [data-testid="private-scenario-grid"] > *') as HTMLElement).click())
  expect(where).toBe('/queens-waltz?work=akatuki')
  expect(host.querySelector('[data-testid="panel"]')?.textContent).toContain('akatuki')
  expect(host.querySelector('[data-testid="private-scenario-grid"]')).toBeNull()
  await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === '作品を変える')!.click())
  expect(where).toBe('/queens-waltz')
})

it('アドレスに ?work= があれば、その作品の空きを開いた状態で始まる（共有・戻る）', async () => {
  await render('/queens-waltz?work=akatuki')
  expect(host.querySelector('[data-testid="panel"]')?.textContent).toContain('akatuki')
})
