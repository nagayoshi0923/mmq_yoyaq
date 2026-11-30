import { expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
const { buildStoreList } = await import('./StoreListPage')

it('公開中の店舗だけを都道府県ごとに、店舗の多い都道府県から並べる（臨時・休止・事務所・休止中の組織は出さない）', () => {
  const orgs = [{ id: 'o1', slug: 'qw', name: 'クインズワルツ', logo_url: null }, { id: 'o2', slug: 'b', name: 'B社' }]
  const stores = [
    { id: 's1', organization_id: 'o1', name: '高田馬場店', address: '東京都新宿区高田馬場4-2-31', status: 'active' },
    { id: 's2', organization_id: 'o1', name: '埼玉大宮店', address: '埼玉県さいたま市大宮区1-1', status: 'active' },
    { id: 's3', organization_id: 'o2', name: '新宿店', address: '東京都新宿区西新宿1-1', status: 'active' },
    { id: 's4', organization_id: 'o1', name: '仮設店', address: '東京都', status: 'active', is_temporary: true },
    { id: 's5', organization_id: 'o1', name: '馬場オフィス', address: '東京都', status: 'active', ownership_type: 'office' },
    { id: 's6', organization_id: 'o9', name: '他社', address: '大阪府大阪市', status: 'active' },
  ]
  const { items, prefectures } = buildStoreList(orgs, stores)
  expect(prefectures).toEqual(['東京都', '埼玉県'])
  expect(items.map(i => i.id)).toEqual(['s3', 's1', 's2'])
  expect(items.find(i => i.id === 's1')).toMatchObject({ organizationSlug: 'qw', address: '新宿区高田馬場4-2-31', prefecture: '東京都' })
})

it('エリアページ用に区市町村も持つ（#1361）', () => {
  const { items } = buildStoreList([{ id: 'o1', slug: 'qw', name: 'クインズワルツ' }], [
    { id: 's1', organization_id: 'o1', name: '大宮店', address: '埼玉県さいたま市大宮区大宮町3-15', status: 'active', access_info: ' 大宮駅 ' },
  ])
  expect(items[0]).toMatchObject({ prefecture: '埼玉県', city: 'さいたま市大宮区', accessInfo: '大宮駅' })
})
