import { Input } from '@/components/ui/input'
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from '@/components/ui/select'
import { Gamepad2, Tag } from 'lucide-react'
import type { ScenarioFormData } from '@/components/modals/ScenarioEditDialogV2/types'
import { statusOptions } from '@/components/modals/ScenarioEditDialogV2/utils/constants'
import { parseIntSafe } from '@/utils/number'

interface GameInfoSectionV2Props {
  formData: ScenarioFormData
  setFormData: React.Dispatch<React.SetStateAction<ScenarioFormData>>
}

// 統一スタイル
const labelStyle = "text-xs font-medium mb-0.5 block"
const hintStyle = "text-[11px] text-muted-foreground mt-0.5"
const inputStyle = "h-7 text-xs"

export function GameInfoSectionV2({ formData, setFormData }: GameInfoSectionV2Props) {
  return (
    <div className="space-y-3">
      {/* ── プレイ情報 ── */}
      <div className="scenario-edit-card">
        <p className="scenario-edit-card__title">
          <Gamepad2 className="h-3.5 w-3.5" />プレイ情報
        </p>

        {/* 男女比 */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[80px] shrink-0 text-right">男女比</span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">男</span>
            <Input id="male_count" type="number" min="0" max="20" value={formData.male_count ?? ''}
              onChange={(e) => setFormData(prev => ({ ...prev, male_count: e.target.value === '' ? null : parseIntSafe(e.target.value, 0) }))}
              placeholder="-" className="h-7 text-xs w-12" />
            <span className="text-xs text-muted-foreground">女</span>
            <Input id="female_count" type="number" min="0" max="20" value={formData.female_count ?? ''}
              onChange={(e) => setFormData(prev => ({ ...prev, female_count: e.target.value === '' ? null : parseIntSafe(e.target.value, 0) }))}
              placeholder="-" className="h-7 text-xs w-12" />
            <span className="text-xs text-muted-foreground">他</span>
            <Input id="other_count" type="number" min="0" max="20" value={formData.other_count ?? ''}
              onChange={(e) => setFormData(prev => ({ ...prev, other_count: e.target.value === '' ? null : parseIntSafe(e.target.value, 0) }))}
              placeholder="-" className="h-7 text-xs w-12" />
          </div>
        </div>

        {/* 難易度 */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[80px] shrink-0 text-right">難易度</span>
          <div className="w-48">
            <Select value={String(formData.difficulty)} onValueChange={(value) => setFormData(prev => ({ ...prev, difficulty: parseInt(value) || 3 }))}>
              <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">★☆☆☆☆ 初心者向け</SelectItem>
                <SelectItem value="2">★★☆☆☆ 易しい</SelectItem>
                <SelectItem value="3">★★★☆☆ 普通</SelectItem>
                <SelectItem value="4">★★★★☆ 難しい</SelectItem>
                <SelectItem value="5">★★★★★ 上級者向け</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* 評価 */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[80px] shrink-0 text-right">評価</span>
          <Input id="rating" type="number" min="1" max="5" step="0.1"
            value={formData.rating || ''}
            onChange={(e) => setFormData(prev => ({ ...prev, rating: e.target.value ? parseFloat(e.target.value) : undefined }))}
            placeholder="未評価" className="h-7 text-xs w-20" />
          <span className="text-[11px] text-muted-foreground">内部評価（1〜5）</span>
        </div>
      </div>

      {/* ── カテゴリ・ステータス ── */}
      <div className="scenario-edit-card">
        <p className="scenario-edit-card__title">
          <Tag className="h-3.5 w-3.5" />ステータス
        </p>

        <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[80px] shrink-0 text-right">ステータス</span>
          <div className="w-40">
            <Select value={formData.status} onValueChange={(value) => setFormData(prev => ({ ...prev, status: value as 'draft' | 'active' | 'retired' }))}>
              <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {statusOptions.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        </div>
      </div>

    </div>
  )
}

