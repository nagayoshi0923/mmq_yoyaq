import { vi } from 'vitest'
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/components/layout/PublicLayout', () => ({ PublicLayout: () => null }))
import { expect, it } from 'vitest'
import { buildStoreList } from './StoreListPage'

it('公開中の店舗を、店舗の多い都道府県から順に店舗ごとに並べる（臨時の店は出さない）', () => {
  const orgs = [{ id: 'o1', slug: 'qw', name: 'クインズワルツ' }, { id: 'o2', slug: 'sp', name: '札幌の店' }]
  const stores = [
    { id: 's1', organization_id: 'o1', name: '高田馬場店', address: '東京都新宿区高田馬場1-1', status: 'active' },
    { id: 's2', organization_id: 'o1', name: '大塚店', address: '東京都豊島区南大塚1-1', status: 'active' },
    { id: 's3', organization_id: 'o2', name: '札幌店', address: '北海道札幌市中央区1-1', status: 'active' },
    { id: 's4', organization_id: 'o1', name: '臨時会場', address: '東京都渋谷区1-1', status: 'active', is_temporary: true },
  ]
  const { items, prefectures } = buildStoreList(orgs, stores as never)
  expect(prefectures).toEqual(['東京都', '北海道'])
  expect(items.map(i => i.id)).toEqual(['s1', 's2', 's3'])
  expect(items[0]).toMatchObject({ organizationSlug: 'qw', prefecture: '東京都' })
})

it('エリアページ用に区市町村も持つ（#1361）', () => {
  const { items } = buildStoreList([{ id: 'o1', slug: 'qw', name: 'クインズワルツ' }], [
    { id: 's1', organization_id: 'o1', name: '大宮店', address: '埼玉県さいたま市大宮区大宮町3-15', status: 'active', access_info: ' 大宮駅 ' },
  ])
  expect(items[0]).toMatchObject({ prefecture: '埼玉県', city: 'さいたま市大宮区', accessInfo: '大宮駅' })
})
