import { beforeEach, describe, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ from: vi.fn(), org: vi.fn(), sales: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { from: mock.from } }))
vi.mock('../../api/_lib/db.js', () => ({ db: { from: mock.from }, getMissingEnvError: () => null }))
vi.mock('../../api/_lib/auth.js', () => ({
  requireAuth: async () => ({ orgId: await mock.org(), role: 'admin' }),
  requireStaff: () => {}, ApiError: class extends Error {},
}))
vi.mock('@/lib/apiClient', () => ({ apiClient: { get: async (url: string) => {
  const { default: handler } = await import('../../api/sales')
  const params = Object.fromEntries(new URL(url, 'https://example.test').searchParams)
  let status = 200
  let body: any
  const res: any = { setHeader: () => {}, status: (code: number) => { status = code; return res }, json: (data: unknown) => { body = data; return res } }
  await handler({ method: 'GET', headers: {}, query: params } as any, res)
  if (status >= 400) throw new Error(body.error)
  return body
} } }))
vi.mock('@/lib/organization', () => ({ getCurrentOrganizationId: mock.org }))
vi.mock('@/hooks/useSalaryOrganization', () => ({ useSalaryOrganization: vi.fn() }))
vi.mock('@/lib/api', () => ({ salesApi: { getSalesByPeriod: mock.sales } }))
vi.mock('@/utils/logger', () => ({ logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { calculateGmWage, createSalarySettingsResolver, fetchSalarySettingsForDate, fetchSalarySettingsForPeriod, type SalarySettings } from './useSalarySettings'
import { fetchSalaryData } from '@/pages/SalaryCalculation/hooks/useSalaryData'
import { calculateSalesData, fetchSalesDataForPeriod } from '@/pages/SalesManagement/hooks/useSalesData'

const old: SalarySettings = {
  effective_from: '2020-01-01', gm_base_pay: 1000, gm_hourly_rate: 1000,
  gm_test_base_pay: 0, gm_test_hourly_rate: 500, reception_fixed_pay: 0,
  use_hourly_table: false, hourly_rates: [], gm_test_hourly_rates: [],
}
const newer: SalarySettings = { ...old, effective_from: '2020-01-16', gm_hourly_rate: 2000, reception_fixed_pay: 500 }

function query(data: unknown, error: unknown = null) {
  const result = { data, error }
  const chain: Record<string, any> = {}
  for (const method of ['select', 'eq', 'gt', 'gte', 'lte', 'order', 'limit', 'in', 'range']) {
    chain[method] = vi.fn(() => chain)
  }
  chain.maybeSingle = vi.fn(async () => result)
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return chain
}

beforeEach(() => {
  vi.clearAllMocks()
  mock.org.mockResolvedValue('org-a')
})

describe('公演日時点の報酬履歴', () => {
  it('期間前・変更当日・変更後を選び、未来の変更を遡及しない', () => {
    const resolve = createSalarySettingsResolver([newer, old, { ...old, effective_from: '2021-01-01', gm_base_pay: 9000 }])
    expect(calculateGmWage(180, false, resolve('2020-01-15'))).toBe(4000)
    expect(calculateGmWage(180, false, resolve('2020-01-16'))).toBe(7000)
    expect(calculateGmWage(180, true, resolve('2020-12-31'))).toBe(1500)
    expect(resolve('2020-01-01').reception_fixed_pay).toBe(0)
    expect(() => resolve('2019-12-31')).toThrow('履歴がありません')
  })

  it('時間別テーブルも当日の条件で計算し、明示された0円を保持する', () => {
    const resolve = createSalarySettingsResolver([old, { ...newer, use_hourly_table: true,
      hourly_rates: [{ hours: 3, amount: 8000 }], gm_test_hourly_rates: [{ hours: 3, amount: 0 }] }])
    expect(calculateGmWage(180, false, resolve('2020-01-16'))).toBe(8000)
    expect(calculateGmWage(180, true, resolve('2020-01-16'))).toBe(0)
  })

  it('不完全な履歴を初期値で埋めない', () => {
    const resolve = createSalarySettingsResolver([{ ...old, gm_base_pay: null } as unknown as SalarySettings])
    expect(() => resolve('2020-01-01')).toThrow('不完全')
  })

  it('組織を指定し、期間前の1件と期間内変更だけをまとめて取得する', async () => {
    mock.org.mockResolvedValue('org-b')
    const before = query(old)
    const changes = query([newer])
    mock.from.mockReturnValueOnce(before).mockReturnValueOnce(changes)
    const resolve = await fetchSalarySettingsForPeriod('2020-01-10', '2020-01-31', 'org-b')
    expect(before.eq).toHaveBeenCalledWith('organization_id', 'org-b')
    expect(changes.eq).toHaveBeenCalledWith('organization_id', 'org-b')
    expect(before.lte).toHaveBeenCalledWith('effective_from', '2020-01-10')
    expect(changes.gt).toHaveBeenCalledWith('effective_from', '2020-01-10')
    expect(changes.lte).toHaveBeenCalledWith('effective_from', '2020-01-31')
    expect(resolve('2020-01-10')).toEqual(old)
    expect(resolve('2020-01-16')).toEqual(newer)
    expect(mock.from).toHaveBeenCalledTimes(2)
    expect(mock.from.mock.calls.every(([table]) => table === 'salary_settings_history')).toBe(true)
  })

  it('履歴のページ上限を超えた変更も取得する', async () => {
    const first = query(Array(500).fill(old))
    const second = query([newer])
    mock.from.mockReturnValueOnce(query(null)).mockReturnValueOnce(first).mockReturnValueOnce(second)
    const resolve = await fetchSalarySettingsForPeriod('2019-01-01', '2020-12-31', 'org-a')
    expect(second.range).toHaveBeenCalledWith(500, 999)
    expect(resolve('2020-01-16')).toEqual(newer)
  })

  it('履歴なしと取得失敗を区別し、現在設定にフォールバックしない', async () => {
    mock.from.mockReturnValue(query(null))
    await expect(fetchSalarySettingsForDate('2019-01-01')).rejects.toThrow('履歴がありません')
    mock.from.mockReturnValue(query(null, { message: 'offline' }))
    await expect(fetchSalarySettingsForDate('2020-01-01')).rejects.toThrow('履歴を取得できません')
    expect(mock.from.mock.calls.every(([table]) => table === 'salary_settings_history')).toBe(true)
  })

  it('組織不明時はデータを取得しない', async () => {
    mock.org.mockResolvedValue(null)
    await expect(fetchSalarySettingsForDate('2020-01-01')).rejects.toThrow('組織')
    expect(mock.from).not.toHaveBeenCalled()
  })
})

const stores = [{ id: 'store-a', name: '店舗', short_name: '店' }]
const dates = ['2020-01-15', '2020-01-16']
const events = dates.map((date, index) => ({
  id: `event-${index}`, date, store_id: 'store-a', scenario: '作品', category: 'open',
  gms: ['メイン', 'サブ', '受付', '参加', '見学'],
  gm_roles: { メイン: 'main', サブ: 'sub', 受付: 'reception', 参加: 'staff', 見学: 'observer' },
  staff_assignments: ['メイン', 'サブ', '受付', '参加', '見学'].map((name, i) => ({ staff_id: `${i}`, staff_name: name, ordinal: i + 1, role: ['main', 'sub', 'reception', 'staff', 'observer'][i], resolution_status: 'resolved', role_confirmed: true })),
  scenarios: { duration: 180 }, scenario_masters: { title: '作品', official_duration: 180 },
  stores: { name: '店舗' }, is_cancelled: false,
}))
const sales = (rows: typeof events, resolve = createSalarySettingsResolver([old, newer])) => calculateSalesData(
  rows, stores, new Date('2020-01-01T00:00:00+09:00'), new Date('2020-01-31T23:59:59+09:00'), [], resolve, new Map(),
)

describe('給与・売上の回帰', () => {
  it('月途中の変更と役割を給与合計・売上合計・公演明細で共通適用する', async () => {
    const staff = query(events[0].gms.map((name, i) => ({ id: `${i}`, name, role: ['gm'] })))
    const performances = query(events)
    mock.from.mockImplementation(table => {
      if (table === 'salary_settings_history') return query(tableCalls++ === 0 ? old : [newer])
      return table === 'staff' ? staff : performances
    })
    let tableCalls = 0
    const salary = await fetchSalaryData(2020, 1, [], 'org-a')
    const report = sales(events)
    expect(salary.totalAmount).toBe(22500)
    expect(report.totalGmCost).toBe(salary.totalAmount)
    expect(report.storeRanking.reduce((sum, row) => sum + row.gmCost, 0)).toBe(report.totalGmCost)
    expect(report.scenarioRanking.reduce((sum, row) => sum + row.gmCost, 0)).toBe(report.totalGmCost)
    expect(report.eventList?.map(event => event.gm_cost)).toEqual([8000, 14500])
    expect(performances.eq).toHaveBeenCalledWith('organization_id', 'org-a')
  })

  it('役割を配列順と取り違えず、個別0円・受付・交通費を全集計で揃える', () => {
    const row = { ...events[0], gms: ['受付', 'サブ', 'メイン'], scenarios: { duration: 180, gm_costs: [{ role: 'main', reward: 0 }, { role: 'sub', reward: 2000 }] } }
    const report = calculateSalesData([row], [{ ...stores[0], transport_allowance: 500 }], new Date('2020-01-01'), new Date('2020-01-31'), [], createSalarySettingsResolver([old]), new Map([['メイン', []], ['サブ', ['store-a']]]))
    expect(report.totalGmCost).toBe(2500)
    expect(report.storeRanking[0].gmCost).toBe(2500)
    expect(report.scenarioRanking[0].gmCost).toBe(2500)
    expect(report.eventList?.[0].gm_cost).toBe(2500)
  })
  it('通常公演のみ個別報酬があってもGMテストは共通報酬で計算する', () => {
    const row = { ...events[0], category: 'gmtest', gms: ['メイン'], scenarios: { duration: 180, gm_costs: [{ role: 'main', reward: 9000, category: 'normal' as const }] } }
    const report = sales([row])
    expect(report.totalGmCost).toBe(1500)
    expect(report.storeRanking[0].gmCost).toBe(1500)
    expect(report.eventList?.[0].gm_cost).toBe(1500)
  })

  it('今日以降の公演も売上と同じくライセンス料・GM報酬を見込みで入れ、件数と売上を分けて返す', () => {
    const future = '2999-01-15'
    const row = { ...events[0], date: future, revenue: 30000, gms: [] as string[], gm_roles: {}, staff_assignments: [],
      scenarios: { duration: 180, license_amount: 4000, gm_costs: [{ role: 'main', reward: 6000 }] } }
    const past = { ...events[0], revenue: 20000, gms: [] as string[], gm_roles: {}, staff_assignments: [],
      scenarios: { duration: 180, license_amount: 4000, gm_costs: [{ role: 'main', reward: 6000 }] } }
    const report = calculateSalesData([past, row], [{ ...stores[0], ownership_type: 'corporate' as const }],
      new Date('2020-01-01T00:00:00+09:00'), new Date('2999-12-31T23:59:59+09:00'), [], createSalarySettingsResolver([old]), new Map())
    expect(report.eventList?.map(event => [event.license_cost, event.gm_cost])).toEqual([[4000, 6000], [4000, 6000]])
    expect(report.totalLicenseCost).toBe(8000)
    expect(report.totalGmCost).toBe(12000)
    expect(report.upcomingEventCount).toBe(1)
    expect(report.upcomingRevenue).toBe(30000)
  })

  it('GMテストを通常給与で計算しない', () => {
    expect(sales(events.map(event => ({ ...event, category: 'gmtest' }))).totalGmCost).toBe(6500)
  })

  it('公演の明示報酬がある場合は履歴で上書きしない', () => {
    const rows = events.map(event => ({ ...event, gms: ['メイン'],
      scenarios: { duration: 180, gm_costs: [{ role: 'main', reward: 1234 }] } }))
    const resolve = vi.fn(() => { throw new Error('履歴不要') })
    expect(sales(rows, resolve).eventList?.map(event => event.gm_cost)).toEqual([1234, 1234])
    expect(resolve).not.toHaveBeenCalled()
  })

  it('中止公演と無報酬の役割は履歴欠落でも0円とする', async () => {
    const staff = events[0].gms.map((name, i) => ({ id: `${i}`, name, role: ['gm'] }))
    mock.from.mockImplementation(table => query(table === 'staff' ? staff : table === 'salary_settings_history' ? null : [
      { ...events[0], is_cancelled: true }, { ...events[1], gms: ['参加', '見学'], staff_assignments: events[1].staff_assignments.slice(3) },
    ]))
    expect((await fetchSalaryData(2020, 1, [])).totalAmount).toBe(0)
    const resolve = vi.fn(() => { throw new Error('履歴不要') })
    expect(sales(events.map(event => ({ ...event, gms: ['参加', '見学'] })), resolve).totalGmCost).toBe(0)
    expect(resolve).not.toHaveBeenCalled()
  })

  it('給与と売上は必要な履歴欠落を計算エラーにする', async () => {
    mock.from.mockImplementation(table => query(table === 'staff'
      ? events[0].gms.map((name, i) => ({ id: `${i}`, name, role: ['gm'] }))
      : table === 'salary_settings_history' ? null : events))
    await expect(fetchSalaryData(2020, 1, [])).rejects.toThrow('履歴がありません')
    expect(() => sales(events, createSalarySettingsResolver([]))).toThrow('履歴がありません')
  })

  it('売上チャート用の拡張期間を含めて履歴を取得する', async () => {
    const histories: ReturnType<typeof query>[] = []
    mock.sales.mockResolvedValue([])
    mock.from.mockImplementation(table => {
      const q = query(table === 'salary_settings_history' ? null : [])
      if (table === 'salary_settings_history') histories.push(q)
      return q
    })
    await fetchSalesDataForPeriod('2020-01-01', '2020-03-31', [], undefined, stores, 'org-a')
    const [, actualEnd] = mock.sales.mock.calls[0]
    expect(histories[1].lte).toHaveBeenCalledWith('effective_from', actualEnd)
  })

  it('切替前の組織のクエリに切替後のデータを格納しない', async () => {
    await expect(fetchSalaryData(2020, 1, [], 'org-b')).rejects.toThrow('組織')
    await expect(fetchSalesDataForPeriod('2020-01-01', '2020-01-31', [], undefined, stores, 'org-b')).rejects.toThrow('組織')
    expect(mock.from).not.toHaveBeenCalled()
  })
})


describe('公演担当のID参照', () => {
  const fixture = (rows: unknown[], staff = [{id: '0', name: '改名後', role: ['gm']}]) => {
    let historyCalls = 0
    mock.from.mockImplementation(table => query(table === 'staff' ? staff : table === 'salary_settings_history' ? (historyCalls++ === 0 ? old : []) : rows))
  }
  it('名前が変更されてもIDで同一スタッフに集計する', async () => {
    fixture([{...events[0], gms: ['旧名'], gm_roles: {}, staff_assignments: [{staff_id: '0',staff_name: '旧名',role: 'main',ordinal: 1,resolution_status: 'resolved', role_confirmed: true}]}])
    const result = await fetchSalaryData(2020,1,[])
    expect(result.staffList[0].staffName).toBe('改名後')
    expect(result.totalAmount).toBe(4000)
    expect(result.unresolvedStaff).toEqual([])
  })
  it('未照合や重複を名前で推測せず警告に含める', async () => {
    fixture([{...events[0], gms: ['改名後','重複'], staff_assignments: [
      {staff_id: null,staff_name: '改名後',role: 'main',ordinal: 1,resolution_status: 'unmatched', role_confirmed: true},
      {staff_id: null,staff_name: '重複',role: 'sub',ordinal: 2,resolution_status: 'duplicate', role_confirmed: true},
    ]}])
    const result = await fetchSalaryData(2020,1,[])
    expect(result.totalAmount).toBe(0)
    expect(result.unresolvedStaff.map(entry => entry.reason)).toEqual(['unmatched','duplicate'])
  })
  it('取得したスタッフに存在しないIDを他の同名スタッフに置き換えない', async () => {
    fixture([{...events[0], gms: ['改名後'], staff_assignments: [{staff_id: 'foreign',staff_name: '改名後',role: 'main',ordinal: 1,resolution_status: 'resolved', role_confirmed: true}]}])
    expect((await fetchSalaryData(2020,1,[])).unresolvedStaff).toHaveLength(1)
  })
  it('役割キーのずれをメインGM報酬として確定しない', async () => {
    fixture([{...events[0],gms:['改名後'],staff_assignments:[{staff_id:'0',staff_name:'改名後',role:'main',ordinal:1,resolution_status:'resolved',role_confirmed:false}]}])
    const result=await fetchSalaryData(2020,1,[])
    expect(result.totalAmount).toBe(0)
    expect(result.unresolvedStaff[0].reason).toBe('role_unconfirmed')
  })
  it('関係の欠損は0名と誤認せず取得エラーにする', async () => {
    fixture([{...events[0], staff_assignments: []}])
    await expect(fetchSalaryData(2020,1,[])).rejects.toThrow('担当者データが一致しない')
  })
  it('担当0名は正常な空集計として扱う', async () => {
    fixture([{...events[0], gms: [], staff_assignments: []}])
    expect((await fetchSalaryData(2020,1,[])).totalAmount).toBe(0)
  })
})

describe('作品別報酬・実効時間・交通費の画面間一致', () => {
  it('受付を含む並びでもGM3・個別0円・組織時間・交通費を給与と売上で揃える', async () => {
    const names = ['受付', 'サブ', 'メイン', '三人目', '参加', '見学']
    const roles = ['reception', 'sub', 'main', 'sub', 'staff', 'observer']
    const staff = names.map((name, i) => ({id: String(i), name, role:['gm'], stores: i === 2 ? [] : ['store-a']}))
    const scenario = {scenario_master_id:'master',duration:240,gm_costs:[{role:'main',reward:0},{role:'sub',reward:2000},{role:'gm3',reward:1234}]}
    const row = {...events[0],scenario_master_id:'master',gms:names,gm_roles:Object.fromEntries(names.map((name,i)=>[name,roles[i]])),scenarios:scenario,
      stores:{name:'店舗',transport_allowance:500},staff_assignments:names.map((name,i)=>({staff_id:String(i),staff_name:name,ordinal:i+1,role:roles[i],resolution_status:'resolved',role_confirmed:true})).reverse()}
    let historyCalls=0
    mock.from.mockImplementation(table => query(table==='staff'?staff:table==='organization_scenarios_with_master'?[scenario]:table==='salary_settings_history'?(historyCalls++===0?old:[]):[row]))
    const salary=await fetchSalaryData(2020,1,[])
    const report=calculateSalesData([row],[{...stores[0],transport_allowance:500}],new Date('2020-01-01'),new Date('2020-01-31'),[],createSalarySettingsResolver([old]),new Map(staff.map(person=>[person.name,person.stores])))
    expect(salary.totalAmount).toBe(3734)
    expect(report.totalGmCost).toBe(salary.totalAmount)
    expect(salary.staffList.find(person=>person.staffName==='メイン')?.totalGMPay).toBe(500)
  })
  it('個別設定のないGMテストは原本の180分ではなく組織の240分を採用する',async()=>{
    const scenario={scenario_master_id:'master',duration:240,gm_costs:[]}
    const row={...events[0],scenario_master_id:'master',category:'gmtest',gms:['メイン'],gm_roles:{...events[0].gm_roles},staff_assignments:[events[0].staff_assignments[0]],scenarios:scenario}
    let historyCalls=0
    mock.from.mockImplementation(table=>query(table==='staff'?[{id:'0',name:'メイン',role:['gm'],stores:['store-a']}]:table==='organization_scenarios_with_master'?[scenario]:table==='salary_settings_history'?(historyCalls++===0?old:[]):[row]))
    expect((await fetchSalaryData(2020,1,[])).totalAmount).toBe(2000)
    expect(sales([row]).totalGmCost).toBe(2000)
  })
})

it('旧公演のタイトル解決でも同じ組織作品の報酬・時間を引き継ぐ',async()=>{
  const scenario={scenario_master_id:'master',duration:240,gm_costs:[{role:'main',reward:8000}]}
  const base={...events[0],gms:['メイン'],gm_roles:{メイン:'main'},staff_assignments:[events[0].staff_assignments[0]]}
  const rows=[{...base,scenario_master_id:'master'},{...base,id:'legacy',scenario_master_id:null,scenario_masters:null}]
  let historyCalls=0
  mock.from.mockImplementation(table=>query(table==='staff'?[{id:'0',name:'メイン',role:['gm'],stores:['store-a']}]:table==='organization_scenarios_with_master'?[scenario]:table==='salary_settings_history'?(historyCalls++===0?old:[]):rows))
  const salary=await fetchSalaryData(2020,1,[])
  expect(salary.totalAmount).toBe(16000)
  expect(salary.staffList[0].gmAssignments.map(assignment=>assignment.pay)).toEqual([8000,8000])
})

it('同じタイトルが別作品IDに対応する時は旧公演を推測せず未解決にする',async()=>{
  const base={...events[0],gms:['メイン'],gm_roles:{メイン:'main'},staff_assignments:[events[0].staff_assignments[0]]}
  const rows=[{...base,scenario_master_id:'master-1'},{...base,id:'other',scenario_master_id:'master-2'},{...base,id:'legacy',scenario_master_id:null,scenario_masters:null}]
  let historyCalls=0
  mock.from.mockImplementation(table=>query(table==='staff'?[{id:'0',name:'メイン',role:['gm'],stores:['store-a']}]:table==='organization_scenarios_with_master'?[]:table==='salary_settings_history'?(historyCalls++===0?old:[]):rows))
  expect((await fetchSalaryData(2020,1,[])).unresolvedEvents).toHaveLength(1)
})

describe('満席か貸切の公演だけ売上に数え、今日以降は見込みに分ける', () => {
  it('開催済みの満席・貸切だけを売上にし、満席でない開催済み公演は売上だけ外す（費用は残す）', () => {
    const base = { store_id: 'store-a', scenario: '作品', category: 'open', gms: [], is_cancelled: false, scenarios: { duration: 180, license_amount: 1000 } }
    const rows = [
      { ...base, id: 'past', date: '2020-01-10', revenue: 10000, current_participants: 8, max_participants: 8 },
      { ...base, id: 'past-open', date: '2020-01-11', revenue: 4000, current_participants: 2, max_participants: 8 },
      { ...base, id: 'full', date: '2099-01-10', revenue: 20000, current_participants: 8, max_participants: 8 },
      { ...base, id: 'private', date: '2099-01-11', category: 'private', revenue: 30000, current_participants: 1, max_participants: 8 },
      { ...base, id: 'open', date: '2099-01-12', revenue: 6000, current_participants: 3, max_participants: 8 },
    ]
    const report = calculateSalesData(rows as any, stores as any, new Date('2020-01-01'), new Date('2099-01-31'), [], createSalarySettingsResolver([old]), new Map())
    expect(report.heldRevenue).toBe(10000)
    expect(report.upcomingFull).toMatchObject({ count: 2, revenue: 50000 })
    expect(report.upcomingNotFull).toMatchObject({ count: 1, revenue: 6000 })
    expect(report.heldNotFull).toMatchObject({ count: 1, revenue: 4000 })
    const outside = [report.upcomingFull!, report.upcomingNotFull!]
    expect(report.heldLicenseCost).toBe(report.totalLicenseCost - outside.reduce((sum, item) => sum + item.licenseCost, 0))
    expect(report.heldGmCost).toBe(report.totalGmCost - outside.reduce((sum, item) => sum + item.gmCost, 0))
    expect(report.heldLicenseCost).toBe(2000) // 満席でない開催済み公演のライセンス料は実際に払うので残す
    expect(report.netProfit).toBe(report.heldRevenue! - report.heldVariableCost! - report.totalFixedCost)
    expect(report.variableCostBreakdown.map(item => item.category)).toEqual(expect.arrayContaining(['ライセンス料', 'GM報酬']))
  })
})
