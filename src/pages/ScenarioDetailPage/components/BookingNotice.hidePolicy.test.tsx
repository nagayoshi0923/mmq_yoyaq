// @vitest-environment jsdom
import type React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/organization', () => ({ resolveOrganizationFromPathSegment: vi.fn(async () => null) }))
vi.mock('@/lib/publicCancellationPolicy', () => ({ fetchPublicCancellationPolicies: vi.fn(async () => []) }))
vi.mock('@/lib/publicBookingPath', () => ({ getOrganizationSlugFromPath: () => null }))
vi.mock('@/components/patterns/cancellation/CancellationPolicyView', () => ({ CancellationPolicyLink: ({ children }: { children: React.ReactNode }) => <a>{children}</a>, CancellationPolicyView: () => null }))
vi.mock('@/lib/api/scenarioPageReadApi', () => ({ scenarioPageReadApi: { listActiveBookingNotices: vi.fn(async () => ({ data: [], error: null })) } }))

import { BookingNotice } from './BookingNotice'

let root: Root
let host: HTMLDivElement
beforeEach(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

const render = (hidePolicy: boolean) => act(async () => root.render(
  <MemoryRouter><BookingNotice mode="schedule" organizationSlug="queens-waltz" storeId="s1" hidePolicy={hidePolicy} /></MemoryRouter>,
))

describe('BookingNotice の hidePolicy（予約内容の確認でキャンセル規定の入口を重ねない）', () => {
  it('ふだんは「キャンセルポリシーを確認」と「公開ページで確認」を出す', async () => {
    await render(false)
    expect(host.textContent).toContain('キャンセルポリシーを確認')
    expect(host.textContent).toContain('公開ページで確認')
  })

  it('hidePolicy のときは両方とも出さない', async () => {
    await render(true)
    expect(host.textContent).not.toContain('キャンセルポリシーを確認')
    expect(host.textContent).not.toContain('公開ページで確認')
  })
})
