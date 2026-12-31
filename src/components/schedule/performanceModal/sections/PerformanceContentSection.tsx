import type { ComponentProps, Dispatch, SetStateAction } from 'react'
import { BookOpen, ExternalLink } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { DEFAULT_MAX_PARTICIPANTS } from '@/constants/game'
import type { EventFormData } from '@/types/schedule'
import type { Scenario, Store } from '@/types'
import {
  hasKitAtVenueOrGroup,
  requiresKitWarningForCategory,
} from '@/utils/scheduleWarnings'

interface PerformanceContentSectionProps {
  CATEGORY_TONE: Record<string, { bg: string; section: string; border: string }>
  formData: EventFormData
  setFormData: Dispatch<SetStateAction<EventFormData>>
  localCurrentParticipants: number
  mode: 'add' | 'edit'
  setPendingScenarioTitle: Dispatch<SetStateAction<string | null>>
  applyScenarioChange: (scenarioTitle: string) => void
  scenarioOptions: ComponentProps<typeof SearchableSelect>['options']
  scenarioOptionsNote?: string
  setIsScenarioDialogOpen: Dispatch<SetStateAction<boolean>>
  scenarios: Scenario[]
  isScenarioAvailableAtVenue: (scenario: Scenario) => boolean
  stores: Store[]
  /** null = 配置取得中（誤警告防止）。空配列 = 使用可能なキットなしとして警告 */
  kitStoreIds: string[] | null
  /** その日に同じ作品を公演する店舗に対してキットが足りない場合（#376） */
  kitShortage?: { demand: number; usable: number } | null
  setEditingScenarioId: Dispatch<SetStateAction<string | null>>
}

/** セクション2: 公演内容（シナリオ/最大定員/公演料金）。PerformanceModal から逐語抽出（presentational・挙動不変） */
export function PerformanceContentSection({
  CATEGORY_TONE,
  formData,
  setFormData,
  localCurrentParticipants,
  mode,
  setPendingScenarioTitle,
  applyScenarioChange,
  scenarioOptions,
  scenarioOptionsNote,
  setIsScenarioDialogOpen,
  scenarios,
  isScenarioAvailableAtVenue,
  stores,
  kitStoreIds,
  kitShortage = null,
  setEditingScenarioId,
}: PerformanceContentSectionProps) {
  return (
          <div className="rounded-lg border p-3 space-y-2" style={CATEGORY_TONE[formData.category] ? { backgroundColor: CATEGORY_TONE[formData.category].section, borderColor: CATEGORY_TONE[formData.category].border } : { backgroundColor: "rgb(248 250 252 / 0.7)" }}>
            <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5 mb-1">
              <BookOpen className="h-3.5 w-3.5" />公演内容
            </p>

            {/* シナリオ */}
            <div className="flex items-start gap-3">
              <Label className="text-xs text-muted-foreground w-[72px] shrink-0 text-right pt-1.5">シナリオ</Label>
              <div className="flex-1 min-w-0">
                <SearchableSelect
                  value={formData.scenario}
                  onValueChange={(scenarioTitle) => {
                    const hasParticipants = localCurrentParticipants > 0
                    const isScenarioChanged = scenarioTitle !== formData.scenario
                    if (mode === 'edit' && hasParticipants && isScenarioChanged) {
                      setPendingScenarioTitle(scenarioTitle)
                      return
                    }
                    applyScenarioChange(scenarioTitle)
                  }}
                  options={scenarioOptions}
                  placeholder="シナリオ"
                  searchPlaceholder="検索..."
                  emptyText="シナリオが見つかりません"
                  emptyActionLabel="シナリオを作成"
                  onEmptyAction={() => setIsScenarioDialogOpen(true)}
                  className="h-7 text-xs"
                  allowClear={!formData.is_private_request}
                  tone={CATEGORY_TONE[formData.category] ? { bg: CATEGORY_TONE[formData.category].bg, selected: CATEGORY_TONE[formData.category].section, border: CATEGORY_TONE[formData.category].border } : undefined}
                  headerContent={
                    <div className="space-y-1">
                    {scenarioOptionsNote && <p className="ts-caption text-muted-foreground">{scenarioOptionsNote}</p>}
                    <span className="flex gap-1 text-[9px] text-muted-foreground">
                      <span className="inline-flex items-center px-1 rounded bg-green-100 text-green-700 border border-green-300">担当+出勤</span>
                      <span className="inline-flex items-center px-1 rounded bg-blue-100 text-blue-700 border border-blue-300">担当</span>
                      <span className="inline-flex items-center px-1 rounded bg-white text-gray-400 border border-gray-200">出勤</span>
                    </span>
                    </div>
                  }
                />
                {formData.is_private_request && <p className="text-[11px] text-purple-600 mt-0.5">※ 貸切のシナリオ変更不可</p>}
                {formData.scenario && !scenarios.find(s => s.title === formData.scenario) && (
                  <div className="mt-0.5 p-1.5 bg-orange-50 border border-orange-200 rounded text-[11px]">
                    <div className="flex items-center gap-1 text-orange-700">
                      <span className="font-semibold">⚠️ 未登録:</span>
                      <span className="font-mono break-all">{formData.scenario}</span>
                    </div>
                    <p className="mt-0.5 text-orange-500">プルダウンから選択してください</p>
                  </div>
                )}
                {formData.scenario && formData.venue && (() => {
                  const selectedScenario = scenarios.find(s => s.title === formData.scenario)
                  if (selectedScenario && !isScenarioAvailableAtVenue(selectedScenario)) {
                    const storeName = stores.find(s => s.id === formData.venue)?.name || formData.venue
                    return (
                      <div className="mt-0.5 p-1.5 bg-orange-50 border border-orange-200 rounded text-[11px]">
                        <div className="flex items-center gap-1 text-orange-700">
                          <span className="font-semibold">⚠️ 公演不可店舗:</span>
                          <span>{storeName}</span>
                        </div>
                        <p className="mt-0.5 text-orange-500">このシナリオは選択中の店舗では公演できません</p>
                      </div>
                    )
                  }
                  return null
                })()}
                {/* キット警告: スケジュール表と同じ判定（良好なキットの配置0件＝未配置として警告）。
                   配置はあっても、その日に同じ作品を公演する店舗に足りない場合は、同じ枠で「不足」として知らせる（#376）。
                   公演モーダルの見た目を変えないため、枠は既存の未配置警告をそのまま使う。kitStoreIds=null は取得中のためスキップ */}
                {formData.scenario && formData.venue && kitStoreIds !== null
                  && requiresKitWarningForCategory(formData.category)
                  // キットを使わない作品（キット数 0。新規イベントで作ったイベントなど）は警告しない
                  && scenarios.find(s => s.title === formData.scenario)?.kit_count !== 0
                  && (!hasKitAtVenueOrGroup(kitStoreIds, formData.venue, stores) || kitShortage)
                  && (() => {
                  const unplaced = !hasKitAtVenueOrGroup(kitStoreIds, formData.venue, stores)
                  const storeName = stores.find(s => s.id === formData.venue)?.name || formData.venue
                  const kitStoreNames = kitStoreIds
                    .map(id => {
                      const store = stores.find(s => s.id === id)
                      return store
                        ? { name: store.short_name || store.name, order: store.display_order ?? 999 }
                        : null
                    })
                    .filter((x): x is { name: string; order: number } => !!x)
                    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ja'))
                    .map(x => x.name)
                    .join(', ')
                  const label = unplaced ? '⚠️ キット未配置:' : '⚠️ キット不足:'
                  const target = unplaced || !kitShortage ? storeName : `この日は ${kitShortage.demand} 店舗で公演があります`
                  const detail = unplaced || !kitShortage
                    ? kitStoreIds.length === 0
                      ? '使用可能なキットがありません（キット配置管理で配置と状態を確認してください）'
                      : `この店舗には使用可能なキットがありません (使用可能なキットの配置: ${kitStoreNames})`
                    : `使用可能なキットは ${kitShortage.usable} 個です。キット配置管理で配置と移動を確認してください。`
                  return (
                    <div className="mt-0.5 p-1.5 bg-amber-50 border border-amber-200 rounded text-[11px]">
                      <div className="flex items-center gap-1 text-amber-700">
                        <span className="font-semibold">{label}</span>
                        <span>{target}</span>
                      </div>
                      <p className="mt-0.5 text-amber-600">{detail}</p>
                    </div>
                  )
                })()}
                {formData.scenario && (() => {
                  const selectedScenario = scenarios.find(s => s.title === formData.scenario)
                  if (selectedScenario) {
                    return (
                      <Button type="button" variant="link" size="sm" className="mt-0.5 h-auto p-0 text-xs"
                        onClick={() => { setEditingScenarioId(selectedScenario.id); setIsScenarioDialogOpen(true) }}>
                        <ExternalLink className="h-3 w-3 mr-1" />シナリオを編集
                      </Button>
                    )
                  }
                  return null
                })()}
              </div>
            </div>

            {/* 最大参加者数 */}
            <div className="flex items-center gap-3">
              <Label className="text-xs text-muted-foreground w-[72px] shrink-0 text-right">最大定員</Label>
              <div className="w-24">
                <Input id="max_participants" type="number" min="1" max="20"
                  value={formData.max_participants}
                  onChange={(e) => setFormData((prev) => ({ ...prev, max_participants: parseInt(e.target.value) || DEFAULT_MAX_PARTICIPANTS }))}
                  disabled={formData.is_private_request} className="h-7 text-xs" />
              </div>
              {formData.scenario && <span className="text-[11px] text-muted-foreground">※ シナリオから自動設定</span>}
            </div>

            {/* 公演料金（場所貸しのみ） */}
            {(formData.category === 'venue_rental' || formData.category === 'venue_rental_free') && (
              <div className="flex items-center gap-3">
                <Label className="text-xs text-muted-foreground w-[72px] shrink-0 text-right">公演料金</Label>
                <div className="w-32">
                  <Input id="venue_rental_fee" type="number" min="0" step="1000" placeholder="12000"
                    value={formData.venue_rental_fee ?? ''}
                    onChange={(e) => setFormData((prev) => ({ ...prev, venue_rental_fee: e.target.value ? parseInt(e.target.value) : undefined }))}
                    className="h-7 text-xs" />
                </div>
                <span className="text-[11px] text-muted-foreground">※ 未入力時は12,000円</span>
              </div>
            )}
          </div>
  )
}
