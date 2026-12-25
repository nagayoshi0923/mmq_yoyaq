import { expect, it } from 'vitest'
import { franchiseStoresToConfirm } from './franchiseStoreConfirm'

const baba = { id: 'baba', ownership_type: 'corporate' }
const omiya = { id: 'omiya', ownership_type: 'franchise' }
const otsuka = { id: 'otsuka', ownership_type: null }

it('埼玉大宮店（フランチャイズ店）を選んでいれば確認する', () => {
  expect(franchiseStoresToConfirm([baba, omiya, otsuka], ['baba', 'omiya'])).toEqual([omiya])
})

it('埼玉大宮店を選んでいなければ確認しない', () => {
  expect(franchiseStoresToConfirm([baba, omiya, otsuka], ['baba', 'otsuka'])).toEqual([])
})

it('選べる店舗がフランチャイズ店だけの組織（札幌店など）では確認しない', () => {
  expect(franchiseStoresToConfirm([{ id: 'sapporo', ownership_type: 'franchise' }], ['sapporo'])).toEqual([])
})
