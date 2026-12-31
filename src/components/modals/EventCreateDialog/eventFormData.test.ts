import { describe, expect, it } from 'vitest'
import { buildOrgScenarioPayload, buildScenarioSaveData } from '@/components/modals/ScenarioEditDialogV2/utils/savePayload'
import { DEFAULT_EVENT_INPUT, EVENT_GENRE, eventToScenarioFormData, validateEventInput, type EventInput } from './eventFormData'

const input = (over: Partial<EventInput> = {}): EventInput => ({ ...DEFAULT_EVENT_INPUT, title: ' 無料体験会 ', organizerName: '札幌店', ...over })

describe('新規イベントの保存値', () => {
  it('カテゴリはキャンペーン・貸切なし・予約サイト掲載・ライセンス0', () => {
    const f = eventToScenarioFormData(input({ participationFee: 1500, playerCountMax: 12 }))
    expect(f.title).toBe('無料体験会')
    expect(f.author).toBe('札幌店')
    expect(f.genre).toEqual([EVENT_GENRE])
    expect(f.scenario_kind).toBe('offsite_only')
    expect(f.accepts_private_booking).toBe(false)
    expect(f.status).toBe('available')
    expect(f.participation_costs).toEqual([{ time_slot: 'normal', amount: 1500, type: 'fixed' }])
    expect(f.production_costs).toEqual([])
    expect(f.license_amount).toBe(0)
    expect(f.player_count_max).toBe(12)
  })

  it('組織ごとの設定にもカテゴリ・貸切なし・参加費が入る（無料は0円のまま）', () => {
    const f = eventToScenarioFormData(input())
    const data = { ...buildScenarioSaveData(f, f.title, 'available', '2026-12-31T00:00:00Z'), participation_fee: 0 }
    const p = buildOrgScenarioPayload({ organizationId: 'org', masterId: 'm', scenarioData: data, formData: f, saveStatus: 'available', sourcePayload: {} })
    expect(p.override_genre).toEqual([EVENT_GENRE])
    expect(p.accepts_private_booking).toBe(false)
    expect(p.scenario_kind).toBe('offsite_only')
    expect(p.participation_fee).toBe(0)
    expect(p.participation_costs).toEqual([{ time_slot: 'normal', amount: 0, type: 'fixed' }])
    expect(p.org_status).toBe('available')
  })

  it('入力の誤りを日本語で返す', () => {
    expect(validateEventInput(input({ title: '  ' }))).toBe('イベント名を入れてください')
    expect(validateEventInput(input({ playerCountMin: 5, playerCountMax: 3 }))).toBe('最大人数は最少人数以上で入れてください')
    expect(validateEventInput(input({ participationFee: NaN }))).toBe('参加費は0円以上で入れてください')
    expect(validateEventInput(input({ durationMinutes: 0 }))).toBe('時間は15分以上で入れてください')
    expect(validateEventInput(input())).toBeNull()
  })
})
