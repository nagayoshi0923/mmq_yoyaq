// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ method: vi.fn(async () => {}), pick: vi.fn(), decide: vi.fn() }))
vi.mock('./castingActions', () => ({ saveCastingMethod: mocks.method, saveCharacterPreference: mocks.pick, saveCastingDecisions: mocks.decide }))
vi.mock('@/components/layout/Header', () => ({ Header: () => null }))
vi.mock('./useGroupCasting', () => ({ useGroupCasting: () => ({}) }))
import { CastingScreen, type CastingScreenProps } from './CastingScreen'

let root: Root
let host: HTMLDivElement
const props = (over: Partial<CastingScreenProps> = {}): CastingScreenProps => ({
  sheet: 'casting-method', groupId: 'g', myMemberId: 'a', isOrganizer: true, method: 'self', assignments: { a: 'x' }, confirmed: false,
  characters: [{ id: 'x', name: '女将' }], members: [{ memberId: 'a', name: 'いちこ', isMe: true, isGuest: false }],
  playerRange: { min: 1, max: 1 }, surveyAvailable: true, onRemind: vi.fn(async () => {}), onChanged: vi.fn(), onBack: vi.fn(), ...over,
})
const render = (node: React.ReactNode) => act(async () => { root.render(<MemoryRouter>{node}</MemoryRouter>) })
beforeEach(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.clearAllMocks() })

const confirmButton = () => Array.from(document.body.querySelectorAll('button')).find(b => b.textContent?.trim() === '変える') as HTMLButtonElement | undefined

it('① 決め方を変えるときは確認してから保存する（押しただけでは消さない。#1036）', async () => {
  const p = props()
  await render(<CastingScreen {...p} />)
  await act(async () => (host.querySelector('[data-testid="casting-method-survey"]') as HTMLButtonElement).click())
  expect(mocks.method).not.toHaveBeenCalled()
  const ok = confirmButton()
  expect(ok).toBeDefined()
  await act(async () => ok!.click())
  expect(mocks.method).toHaveBeenCalledWith('g', 'survey', 'self', { a: 'x' })
})

it('① まだ決め方が無いときは確認なしで保存する', async () => {
  await render(<CastingScreen {...props({ method: null, assignments: {} })} />)
  await act(async () => (host.querySelector('[data-testid="casting-method-self"]') as HTMLButtonElement).click())
  expect(mocks.method).toHaveBeenCalledWith('g', 'self', null, {})
  expect(confirmButton()).toBeUndefined()
})
