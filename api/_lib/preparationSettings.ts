import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from './db.js'
import { ApiError, requireStaff, type AuthUser } from './auth.js'
import type { MinuteLayers, PreparationSettings } from '../../supabase/functions/_shared/preparation-settings.js'
export async function preparationSettings(_req: VercelRequest, res: VercelResponse, user: AuthUser) {
  requireStaff(user)
  if (!db || !user.orgId) throw new ApiError(403, '組織情報が必要です')
  const [scenarios, overrides] = await Promise.all([
    db.from('organization_scenarios').select('id,scenario_master_id,extra_preparation_time').eq('organization_id', user.orgId),
    db.from('operating_setting_overrides').select('store_id,organization_scenario_id,schedule_event_id,settings').eq('organization_id', user.orgId),
  ])
  if (scenarios.error || overrides.error) throw new ApiError(500, '準備時間を取得できませんでした')
  const cleanup: MinuteLayers = { organization: null, stores: {}, scenarios: {}, performances: {} }
  const result: PreparationSettings = { organization: null, stores: {}, scenarios: {}, performances: {}, cleanup }
  const masterIds = new Map<string,string>()
  for (const row of scenarios.data ?? []) {
    result.scenarios[row.id] = row.extra_preparation_time == null ? null : 60 + row.extra_preparation_time
    masterIds.set(row.id,row.scenario_master_id)
  }
  const put = (target: MinuteLayers, row: { store_id: string | null; organization_scenario_id: string | null; schedule_event_id: string | null }, value: number | null) => {
    if (row.schedule_event_id) target.performances[row.schedule_event_id] = value
    else if (row.organization_scenario_id) target.scenarios[row.organization_scenario_id] = value
    else if (row.store_id) target.stores[row.store_id] = value
    else target.organization = value
  }
  for (const row of overrides.data ?? []) {
    if (Object.prototype.hasOwnProperty.call(row.settings, 'preparation_minutes')) put(result, row, row.settings.preparation_minutes as number | null)
    if (Object.prototype.hasOwnProperty.call(row.settings, 'cleanup_minutes')) put(cleanup, row, row.settings.cleanup_minutes as number | null)
  }
  for (const [id,master] of masterIds) if (master) {
    result.scenarios[master] = result.scenarios[id]
    if (Object.prototype.hasOwnProperty.call(cleanup.scenarios, id)) cleanup.scenarios[master] = cleanup.scenarios[id]
  }
  res.setHeader('Cache-Control', 'no-store')
  return res.status(200).json(result)
}
