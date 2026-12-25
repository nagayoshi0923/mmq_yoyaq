// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FranchiseStoreConfirmDialog } from './FranchiseStoreConfirmDialog'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

const omiya = { id: 'omiya', name: '埼玉大宮店', address: '埼玉県さいたま市' }
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text)!

it('埼玉大宮店が入っていると伝え、含めて進む・外すを選べる', async () => {
  const onProceed = vi.fn(); const onRemove = vi.fn()
  await act(async () => root.render(
    <FranchiseStoreConfirmDialog open stores={[omiya]} onOpenChange={() => {}} onProceed={onProceed} onRemove={onRemove} />,
  ))
  const dialog = document.querySelector('[data-testid="franchise-store-confirm"]')!
  expect(dialog.textContent).toContain('希望店舗に埼玉大宮店が入っています')
  expect(dialog.textContent).toContain('埼玉県さいたま市')
  await act(async () => button('埼玉大宮店も含めて進む').click())
  expect(onProceed).toHaveBeenCalledTimes(1)
  await act(async () => button('埼玉大宮店を外す').click())
  expect(onRemove).toHaveBeenCalledTimes(1)
})
