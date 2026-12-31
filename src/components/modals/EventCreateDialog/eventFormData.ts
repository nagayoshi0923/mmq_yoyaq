/**
 * 「新規イベント」（無料会・交流会など、マーダーミステリーの作品ではない催し）の入力から、
 * 作品の保存に使う値（ScenarioFormData）を作る。
 *
 * 予約サイトは作品を通してしか予約できないため、イベントも作品として登録する。
 * ただし作品の入力画面は項目が多いので、イベントに要る項目だけを受け取り、残りはイベント向けに固定する。
 * - カテゴリは「キャンペーン」（新作の欄に出さず、トップのキャンペーン欄に出す。2026-12-26 えいきち）
 * - 種別は「出張公演限定」（予約サイトには出すが、貸切の申込は受けない）
 * - ライセンス料・制作費・GM報酬は 0
 */
import { newScenarioFormData } from '@/components/modals/ScenarioEditDialogV2/utils/formData'
import type { ScenarioFormData } from '@/components/modals/ScenarioEditDialogV2/types'

/** イベントに付けるカテゴリ。本番の CAMPAIGN_GENRE（src/components/public-top/campaign.ts）と同じ文字 */
export const EVENT_GENRE = 'キャンペーン'

export type EventInput = {
  title: string
  description: string
  keyVisualUrl: string
  durationMinutes: number
  playerCountMin: number
  playerCountMax: number
  participationFee: number
  /** 主催者として作者欄に入れる名前（組織名） */
  organizerName: string
}

export const DEFAULT_EVENT_INPUT: Omit<EventInput, 'organizerName'> = {
  title: '',
  description: '',
  keyVisualUrl: '',
  durationMinutes: 120,
  playerCountMin: 1,
  playerCountMax: 10,
  participationFee: 0,
}

/** 入力の誤りを、画面にそのまま出せる文で返す（無ければ null） */
export function validateEventInput(input: EventInput): string | null {
  if (!input.title.trim()) return 'イベント名を入れてください'
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 15) return '時間は15分以上で入れてください'
  if (!Number.isInteger(input.playerCountMin) || input.playerCountMin < 1) return '最少人数は1人以上で入れてください'
  if (!Number.isInteger(input.playerCountMax) || input.playerCountMax < input.playerCountMin) return '最大人数は最少人数以上で入れてください'
  if (!Number.isInteger(input.participationFee) || input.participationFee < 0) return '参加費は0円以上で入れてください'
  return null
}

export function eventToScenarioFormData(input: EventInput): ScenarioFormData {
  const base = newScenarioFormData()
  const fee = input.participationFee
  return {
    ...base,
    title: input.title.trim(),
    author: input.organizerName.trim(),
    description: input.description.trim(),
    key_visual_url: input.keyVisualUrl,
    duration: input.durationMinutes,
    weekend_duration: null,
    player_count_min: input.playerCountMin,
    player_count_max: input.playerCountMax,
    genre: [EVENT_GENRE],
    status: 'available',
    participation_fee: fee,
    // 通常の参加費だけ。GMテストの料金はイベントには無い
    participation_costs: [{ time_slot: 'normal', amount: fee, type: 'fixed' }],
    flexible_pricing: { ...base.flexible_pricing, base_pricing: { participation_fee: fee } },
    production_costs: [],
    required_props: [],
    license_amount: 0,
    gm_test_license_amount: 0,
    license_rewards: [
      { item: 'normal', amount: 0, type: 'fixed' },
      { item: 'gmtest', amount: 0, type: 'fixed' },
    ],
    franchise_license_rewards: [
      { item: 'normal', amount: 0, type: 'fixed' },
      { item: 'gmtest', amount: 0, type: 'fixed' },
    ],
    gm_assignments: [],
    has_pre_reading: false,
    scenario_kind: 'offsite_only',
    accepts_private_booking: false,
  }
}
