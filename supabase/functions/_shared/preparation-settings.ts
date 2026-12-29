import { resolveSetting, type SettingLayers } from './settings-inheritance.ts'
/** 各段の個別指定（null は継承）。キーは店舗ID・作品ID（organization_scenarios.id と scenario_master_id の両方）・公演ID */
export interface MinuteLayers {
  organization: number | null
  stores: Record<string, number | null>
  scenarios: Record<string, number | null>
  performances: Record<string, number | null>
}
export interface PreparationSettings extends MinuteLayers {
  /** 片付け時間（公演の後に空ける分）。古いAPIの応答では無いことがある（そのときは 0 分） */
  cleanup?: MinuteLayers
}
export interface PreparationContext { storeId?: string | null; scenarioId?: string | null; scenarioMasterId?: string | null; eventId?: string | null }
function resolveMinutes(data: MinuteLayers, context: PreparationContext, key: string, fallback: number): number {
  const scenario = context.scenarioId && Object.prototype.hasOwnProperty.call(data.scenarios, context.scenarioId) ? context.scenarioId : context.scenarioMasterId
  const layers: SettingLayers = {
    organization: { [key]: data.organization },
    store: { [key]: context.storeId ? data.stores[context.storeId] : null },
    scenario: { [key]: scenario ? data.scenarios[scenario] : null },
    performance: { [key]: context.eventId ? data.performances[context.eventId] : null },
  }
  return Number(resolveSetting(key, fallback, layers).value)
}
/** その公演の前に空ける時間（分）。MMQ の既定 60 */
export function resolvePreparationMinutes(data: PreparationSettings, context: PreparationContext): number {
  return resolveMinutes(data, context, 'preparation_minutes', 60)
}
/** その公演の後に空ける時間（分）。MMQ の既定 0 */
export function resolveCleanupMinutes(data: PreparationSettings, context: PreparationContext): number {
  return data.cleanup ? resolveMinutes(data.cleanup, context, 'cleanup_minutes', 0) : 0
}
