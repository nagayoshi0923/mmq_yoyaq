import { useRef, useState, useMemo, useEffect } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
import { MultiSelect } from '@/components/ui/multi-select'
import { SCENARIO_START_TIME_OPTIONS } from '@/lib/privateBookingSlotStartTimes'
import { StoreMultiSelect } from '@/components/ui/store-multi-select'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Upload, X, Trash2, Wand2, FileText, BookOpen, Settings } from 'lucide-react'
import { OptimizedImage } from '@/components/ui/optimized-image'
import { uploadImage, validateImageFile } from '@/lib/uploadImage'
import { logger } from '@/utils/logger'
import { showToast } from '@/utils/toast'
import { generateSlugFromTitle } from '@/utils/toRomaji'
import type { ScenarioFormData } from '@/components/modals/ScenarioEditDialogV2/types'
import { SENSITIVE_TOPICS } from '@/constants/sensitiveTopics'
import { useOrgScenariosForOptions } from '@/pages/ScenarioManagement/hooks/useOrgScenariosForOptions'
import { storeApi } from '@/lib/api'
import type { Store } from '@/types'
import { orgMasterApi } from '@/lib/api/orgMasterApi'
import { getCurrentOrganizationId } from '@/lib/organization'
import { useQueryClient } from '@tanstack/react-query'
import { parseIntSafe } from '@/utils/number'
import { ScenarioCategoryField } from './ScenarioCategoryField'
import { missingRequiredScenarioFields, normalParticipationFee, withNormalParticipationFee } from '@/components/modals/ScenarioEditDialogV2/utils/formData'

// 統一スタイル（コンパクト）
const labelStyle = "text-xs font-medium mb-0.5 block"
const hintStyle = "text-[11px] text-muted-foreground mt-0.5"
const inputStyle = "h-7 text-xs"

interface BasicInfoSectionV2Props {
  formData: ScenarioFormData
  setFormData: React.Dispatch<React.SetStateAction<ScenarioFormData>>
  scenarioId?: string | null
  onDelete?: () => void
}

export function BasicInfoSectionV2({ formData, setFormData, scenarioId, onDelete }: BasicInfoSectionV2Props) {
  const imageInputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [isAddAuthorDialogOpen, setIsAddAuthorDialogOpen] = useState(false)
  const [newAuthorName, setNewAuthorName] = useState('')
  const [editingOldAuthorName, setEditingOldAuthorName] = useState<string | null>(null)
  const [stores, setStores] = useState<Store[]>([])
  const queryClient = useQueryClient()
  const missing = missingRequiredScenarioFields(formData)
  const normalFee = normalParticipationFee(formData)
  
  useEffect(() => {
    const loadStores = async () => {
      try {
        const storesData = await storeApi.getAll()
        setStores(storesData)
      } catch (error) {
        logger.error('店舗データの取得エラー:', error)
      }
    }
    loadStores()
  }, [])
  
  const storeOptions = useMemo(() => {
    return stores.map(store => ({ id: store.id, name: store.name }))
  }, [stores])
  
  // organization_authors テーブルから作者情報を取得（sort_order 順）
  const { authors: orgAuthors } = useOrgScenariosForOptions()

  // 作者を organization_authors テーブルに自動登録
  const ensureAuthorInTable = async (name: string) => {
    try {
      const orgId = await getCurrentOrganizationId()
      if (!orgId) return
      await orgMasterApi.ensureAuthor(orgId, name)
      queryClient.invalidateQueries({ queryKey: ['org-authors'] })
    } catch {
      // テーブル登録失敗は致命的ではないので無視
    }
  }
  
  const authorEmailMap = useMemo(() => {
    // NOTE: author_email は scenarios テーブルにしかないため、ここでは空マップ
    // 将来 organization_scenarios に追加する場合はここを拡張
    return new Map<string, string>()
  }, [])
  
  const authorOptions = useMemo(() => {
    const authors = new Set<string>(orgAuthors)
    if (formData.author && !authors.has(formData.author)) {
      authors.add(formData.author)
    }
    return Array.from(authors).sort().map(author => ({ id: author, name: author }))
  }, [orgAuthors, formData.author])

  const handleAuthorChange = (authorName: string) => {
    setFormData(prev => {
      const existingEmail = authorEmailMap.get(authorName)
      return {
        ...prev,
        author: authorName,
        author_email: prev.author_email || existingEmail || ''
      }
    })
  }

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    // サイズ制限を緩和（20MBまで、大きな画像は自動圧縮される）
    const validation = validateImageFile(file, 20)
    if (!validation.valid) {
      showToast.error(validation.error || 'ファイルバリデーションエラー')
      return
    }

    setUploading(true)
    try {
      const result = await uploadImage(file, 'key-visuals')
      if (result) {
        setFormData(prev => ({ ...prev, key_visual_url: result.url }))
      } else {
        showToast.error('画像のアップロードに失敗しました')
      }
    } catch (error) {
      logger.error('画像アップロードエラー:', error)
      showToast.error('画像のアップロードに失敗しました')
    } finally {
      setUploading(false)
      if (imageInputRef.current) imageInputRef.current.value = ''
    }
  }

  const handleImageRemove = () => {
    // eslint-disable-next-line no-alert, no-restricted-globals
    if (confirm('画像を削除しますか？')) {
      setFormData(prev => ({ ...prev, key_visual_url: '' }))
    }
  }

  const handleAddAuthor = async () => {
    if (!newAuthorName.trim()) {
      showToast.warning('作者名を入力してください')
      return
    }
    const trimmedName = newAuthorName.trim()

    // 編集・新規追加どちらも、現在のシナリオの作者名を変更するだけ
    // 保存時に organization_scenarios.override_author に保存される
    setFormData(prev => ({ ...prev, author: trimmedName }))

    if (editingOldAuthorName !== null && editingOldAuthorName !== trimmedName) {
      showToast.success(`作者名を「${trimmedName}」に変更しました（保存ボタンで反映）`)
    } else if (editingOldAuthorName === null) {
      // 新規追加時: テーブルにも自動登録
      await ensureAuthorInTable(trimmedName)
    }

    setNewAuthorName('')
    setEditingOldAuthorName(null)
    setIsAddAuthorDialogOpen(false)
  }

  return (
    <div className="space-y-3">

      {/* ── 基本情報 ── */}
      <div className="scenario-edit-card">
        <p className="scenario-edit-card__title">
          <FileText className="h-3.5 w-3.5" />基本情報
        </p>
        <p className="text-xs text-muted-foreground" role="status">
          {missing.length === 0
            ? '* の項目はそろっています。入力すると自動で保存されます。'
            : `* は必須です。あと「${missing.join('」「')}」を入れると自動で保存されます。`}
        </p>

        {/* 画像 + 管理作品 */}
        <div className="flex items-start gap-3">
          <span className="text-xs text-muted-foreground w-[72px] shrink-0 text-right pt-1">画像</span>
          <div className="flex items-start gap-4 flex-1">
            <div className="w-14 shrink-0">
              {formData.key_visual_url ? (
                <div className="relative group">
                  <OptimizedImage src={formData.key_visual_url} alt="Key Visual"
                    className="w-full aspect-[3/4] object-cover rounded border" />
                  <Button type="button" variant="destructive" size="icon"
                    className="absolute top-0 right-0 h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={handleImageRemove}>
                    <X className="h-2.5 w-2.5" />
                  </Button>
                </div>
              ) : (
                <div className="w-full aspect-[3/4] border-2 border-dashed rounded flex items-center justify-center bg-muted/30 hover:bg-muted/50 cursor-pointer"
                  onClick={() => imageInputRef.current?.click()}>
                  <input ref={imageInputRef} type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  <Upload className="h-4 w-4 text-muted-foreground" />
                </div>
              )}
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <Switch id="scenario_type" checked={formData.scenario_type === 'managed'}
                onCheckedChange={(checked) => setFormData(prev => ({ ...prev, scenario_type: checked ? 'managed' : 'normal' }))}
                className="shrink-0" />
              <Label htmlFor="scenario_type" className="text-xs cursor-pointer whitespace-nowrap">管理作品</Label>
              {formData.scenario_type === 'managed' && (
                <Badge className="bg-blue-100 text-blue-800 text-[10px] px-1 py-0">ライセンス管理</Badge>
              )}
            </div>
          </div>
        </div>

        {/* タイトル */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[72px] shrink-0 text-right">タイトル *</span>
          <Input id="title" value={formData.title}
            onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
            placeholder="シナリオ名称" className="h-7 text-xs flex-1" />
        </div>

        {/* Slug */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[72px] shrink-0 text-right">Slug</span>
          <div className="flex gap-1 flex-1">
            <Input id="slug" value={formData.slug || ''}
              onChange={(e) => setFormData(prev => ({ ...prev, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))}
              placeholder="aiu-kairo" className="h-7 text-xs flex-1" />
            <Button type="button" variant="outline" size="sm" className="h-7 px-2"
              onClick={() => { if (formData.title) { setFormData(prev => ({ ...prev, slug: generateSlugFromTitle(formData.title) })); showToast.success('slug生成完了') } else showToast.error('タイトルを入力') }}
              title="タイトルから自動生成">
              <Wand2 className="h-3 w-3" />
            </Button>
          </div>
        </div>

        {/* 作者 */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[72px] shrink-0 text-right">作者 *</span>
          <div className="flex-1">
            <MultiSelect options={authorOptions} selectedValues={formData.author ? [formData.author] : []}
              onSelectionChange={(values) => handleAuthorChange(values[0] || '')}
              placeholder="選択" showBadges={true} emptyText="見つかりません"
              emptyActionLabel="+ 追加"
              onEmptyAction={() => { setEditingOldAuthorName(null); setNewAuthorName(''); setIsAddAuthorDialogOpen(true) }}
              onEditOption={(value) => { setEditingOldAuthorName(value); setNewAuthorName(value); setIsAddAuthorDialogOpen(true) }}
              closeOnSelect={true} />
          </div>
        </div>

        {/* 所要時間 */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[72px] shrink-0 text-right">所要時間 *</span>
          <div className="flex items-center gap-2 flex-1">
            <div className="relative w-24">
              <Input id="duration" type="text" inputMode="numeric"
                value={formData.duration === 0 ? '' : String(formData.duration ?? '')}
                onChange={(e) => { const val = e.target.value.replace(/[^0-9]/g, ''); setFormData(prev => ({ ...prev, duration: val === '' ? 0 : parseInt(val, 10) })) }}
                className="h-7 text-xs pr-7" />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">分</span>
            </div>
            <span className="text-xs text-muted-foreground">平日</span>
            <div className="relative w-24">
              <Input id="weekend_duration" type="number" min="30" max="480"
                value={formData.weekend_duration ?? ''}
                onChange={(e) => setFormData(prev => ({ ...prev, weekend_duration: e.target.value ? parseInt(e.target.value) : null }))}
                placeholder="同じ" className="h-7 text-xs pr-7" />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">分</span>
            </div>
            <span className="text-xs text-muted-foreground">土日祝</span>
          </div>
        </div>

        {/* プレイ人数 */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[72px] shrink-0 text-right">プレイ人数 *</span>
          <div className="flex items-center gap-2">
            <Input id="player_count_min" type="number" min="1" max="20" value={formData.player_count_min}
              onChange={(e) => setFormData(prev => ({ ...prev, player_count_min: parseIntSafe(e.target.value, 4) }))}
              className="h-7 text-xs w-14" />
            <span className="text-xs text-muted-foreground">〜</span>
            <Input id="player_count_max" type="number" min="1" max="20" value={formData.player_count_max}
              onChange={(e) => setFormData(prev => ({ ...prev, player_count_max: parseIntSafe(e.target.value, 8) }))}
              className="h-7 text-xs w-14" />
            <span className="text-xs text-muted-foreground">人</span>
          </div>
        </div>

        {/* 参加費（通常公演）。細かい料金は「料金」タブ */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[72px] shrink-0 text-right">参加費 *</span>
          <div className="relative w-28">
            <Input id="normal_participation_fee" type="text" inputMode="numeric"
              value={normalFee === null ? '' : String(normalFee)}
              onChange={(e) => { const val = e.target.value.replace(/[^0-9]/g, ''); setFormData(prev => withNormalParticipationFee(prev, val === '' ? null : parseInt(val, 10))) }}
              placeholder="0で無料" className="h-7 text-xs pr-7" />
            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">円</span>
          </div>
          <span className="text-xs text-muted-foreground">1人あたり・通常公演（時間帯ごとの料金は「料金」タブ）</span>
        </div>

        <ScenarioCategoryField formData={formData} setFormData={setFormData} />

        {/* メール */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[72px] shrink-0 text-right">
            メール
            {formData.author && authorEmailMap.has(formData.author) && <span className="text-green-600 ml-1">✓</span>}
          </span>
          <Input id="author_email" type="email" value={formData.author_email || ''}
            onChange={(e) => setFormData(prev => ({ ...prev, author_email: e.target.value }))}
            placeholder="報告送信先" className="h-7 text-xs flex-1" />
        </div>
      </div>

      {/* ── 説明 ── */}
      <div className="scenario-edit-card">
        <p className="scenario-edit-card__title">
          <BookOpen className="h-3.5 w-3.5" />説明
        </p>

        <div className="flex items-start gap-3">
          <span className="text-xs text-muted-foreground w-[72px] shrink-0 text-right pt-1.5">あらすじ</span>
          <div className="flex-1">
            <Textarea id="description" value={formData.description}
              onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
              rows={3} placeholder="説明を入力（予約サイト表示用）" className="text-[11px]" />
          </div>
        </div>

        <div className="flex items-start gap-3">
          <span className="text-xs text-muted-foreground w-[72px] shrink-0 text-right pt-1.5">特記事項</span>
          <div className="flex-1">
            <Textarea id="caution" value={formData.caution || ''}
              onChange={(e) => setFormData(prev => ({ ...prev, caution: e.target.value }))}
              rows={2} placeholder="例: ホラー表現あり / 暗い部屋での公演 / 激しい運動あり" className="text-[11px]" />
            <p className="text-[11px] text-muted-foreground mt-0.5">シナリオ詳細ページに表示</p>
          </div>
        </div>

        {/* センシティブ項目（顧客側のセルフチェック診断用） */}
        <div className="flex items-start gap-3">
          <span className="text-xs text-muted-foreground w-[72px] shrink-0 text-right pt-1.5">
            センシティブ項目
          </span>
          <div className="flex-1">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5">
              {SENSITIVE_TOPICS.map((topic) => {
                const checked = (formData.sensitive_tags || []).includes(topic.key)
                return (
                  <div key={topic.key} className="flex items-center gap-2">
                    <Checkbox
                      id={`sensitive-${topic.key}`}
                      checked={checked}
                      onCheckedChange={(next) => {
                        setFormData(prev => {
                          const current = prev.sensitive_tags || []
                          return {
                            ...prev,
                            sensitive_tags: next === true
                              ? (current.includes(topic.key) ? current : [...current, topic.key])
                              : current.filter(key => key !== topic.key),
                          }
                        })
                      }}
                    />
                    <Label htmlFor={`sensitive-${topic.key}`} className="text-xs cursor-pointer">
                      {topic.label}
                    </Label>
                  </div>
                )
              })}
            </div>
            <p className={hintStyle}>
              この作品に含まれる描写を選択してください。お客さんの詳細ページのセルフチェック診断に使われます。未選択の場合は診断セクション自体が表示されません。
            </p>
          </div>
        </div>
      </div>

      {/* ── 公開状態 ── */}
      <div className="scenario-edit-card">
        <p className="scenario-edit-card__title">
          <Settings className="h-3.5 w-3.5" />公開状態
        </p>

        {/* サイト表示 */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[88px] shrink-0 text-right">サイト表示</span>
          <div className="flex-1 flex items-center gap-2">
            <Switch
              checked={formData.status !== 'unavailable'}
              onCheckedChange={(checked) => setFormData(prev => ({ ...prev, status: checked ? 'available' : 'unavailable' }))}
            />
            <span className="text-[11px] text-muted-foreground">
              {formData.status === 'unavailable' ? 'OFF（予約サイト非表示）' : 'ON（予約サイトに掲載）'}
            </span>
          </div>
        </div>

        {/* 近日公開モード（サイト表示 ON のときだけ） */}
        {formData.status !== 'unavailable' && (
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground w-[88px] shrink-0 text-right">近日公開</span>
            <div className="flex-1 flex items-center gap-2">
              <Switch
                checked={formData.status === 'draft'}
                onCheckedChange={(checked) => setFormData(prev => ({ ...prev, status: checked ? 'draft' : 'available' }))}
              />
              <span className="text-[11px] text-muted-foreground">
                {formData.status === 'draft' ? 'ON（一覧に「まもなく」表示・予約不可）' : 'OFF（通常公開）'}
              </span>
            </div>
          </div>
        )}

        {/* 貸切受付 */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[88px] shrink-0 text-right">貸切受付</span>
          <div className="flex-1 flex items-center gap-2">
            <Switch
              checked={formData.accepts_private_booking ?? true}
              onCheckedChange={(checked) => setFormData(prev => ({ ...prev, accepts_private_booking: checked }))}
            />
            <span className="text-[11px] text-muted-foreground">
              {formData.accepts_private_booking === false ? 'OFF（貸切休止中）' : 'ON（受付中）'}
            </span>
          </div>
        </div>

        {/* シナリオ種別 */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[88px] shrink-0 text-right">種別</span>
          <div className="w-56">
            <Select
              value={formData.scenario_kind || 'regular'}
              onValueChange={(value) => setFormData(prev => ({ ...prev, scenario_kind: value as 'regular' | 'online_item' | 'offsite_only' | 'package' }))}
            >
              <SelectTrigger className="h-7 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="regular">通常シナリオ</SelectItem>
                <SelectItem value="online_item">オンライン販売アイテム</SelectItem>
                <SelectItem value="offsite_only">出張公演限定</SelectItem>
                <SelectItem value="package">パッケージ販売</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <span className="text-[11px] text-muted-foreground">
            {formData.scenario_kind === 'online_item' && '予約サイト非掲載（ライセンス報告でのみ使用）'}
            {formData.scenario_kind === 'offsite_only' && '予約サイト掲載・貸切受付なし'}
            {formData.scenario_kind === 'package' && 'パッケージ販売（担当作品ページに表示しない）'}
            {(!formData.scenario_kind || formData.scenario_kind === 'regular') && '予約・貸切ともに受付'}
          </span>
        </div>
      </div>

      {/* ── シナリオ属性 ── */}
      <div className="scenario-edit-card">
        <p className="scenario-edit-card__title">
          <Settings className="h-3.5 w-3.5" />シナリオ属性
        </p>

        {/* キット数 */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-[88px] shrink-0 text-right">キット数</span>
          <div className="w-20">
            <Select value={String(formData.kit_count ?? 1)} onValueChange={(value) => {
              const kitCount = parseInt(value)
              setFormData(prev => {
                let newCosts = [...prev.production_costs]
                const kitIndex = newCosts.findIndex(c => c.item === 'キット')
                if (kitCount === 0) {
                  newCosts = newCosts.filter(c => c.item !== 'キット')
                } else if (kitIndex >= 0) {
                  newCosts[kitIndex] = { ...newCosts[kitIndex], amount: kitCount * 30000 }
                } else {
                  newCosts = [{ item: 'キット', amount: kitCount * 30000 }, ...newCosts]
                }
                if (!newCosts.find(c => c.item === 'マニュアル')) newCosts.push({ item: 'マニュアル', amount: 10000 })
                if (!newCosts.find(c => c.item === 'スライド')) newCosts.push({ item: 'スライド', amount: 10000 })
                return { ...prev, kit_count: kitCount, production_costs: newCosts }
              })
            }}>
              <SelectTrigger className="h-7 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[0,1,2,3,4,5,6,7,8,9,10].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* 公演可能店舗 */}
        <div className="flex items-start gap-3">
          <span className="text-xs text-muted-foreground w-[88px] shrink-0 text-right pt-1.5">公演可能店舗</span>
          <div className="flex-1">
            <StoreMultiSelect stores={stores} selectedStoreIds={formData.available_stores || []}
              onStoreIdsChange={(storeIds) => setFormData(prev => ({ ...prev, available_stores: storeIds }))}
              hideLabel={true} placeholder="全店舗で公演可能" />
          </div>
        </div>
      </div>

      {/* ── 期間・時間枠 ── */}
      <div className="scenario-edit-card">
        <p className="scenario-edit-card__title">
          <Settings className="h-3.5 w-3.5" />期間・時間枠
        </p>

        {/* シナリオ全体の公演期間（期間限定公演用） */}
        <div className="scenario-edit-field">
          <span className="scenario-edit-field__label">公演期間</span>
          <div className="scenario-edit-field__control space-y-2">
            <div className="grid grid-cols-1 gap-2">
              <label className="min-w-0 block space-y-0.5">
                <span className="text-[10px] text-muted-foreground">開始</span>
                <Input type="date" value={formData.available_from || ''}
                  onChange={(e) => setFormData(prev => ({ ...prev, available_from: e.target.value || null }))}
                  className="h-7 w-full min-w-0 max-w-full text-xs" />
              </label>
              <label className="min-w-0 block space-y-0.5">
                <span className="text-[10px] text-muted-foreground">終了</span>
                <Input type="date" value={formData.available_until || ''}
                  onChange={(e) => setFormData(prev => ({ ...prev, available_until: e.target.value || null }))}
                  className="h-7 w-full min-w-0 max-w-full text-xs" />
              </label>
            </div>
            {(formData.available_from || formData.available_until) && (
              <button type="button"
                onClick={() => setFormData(prev => ({ ...prev, available_from: null, available_until: null }))}
                className="text-xs text-red-500 hover:text-red-700">クリア</button>
            )}
            <p className="text-[11px] text-muted-foreground break-words">
              期間限定公演用。設定すると掲載・通常公演・貸切すべて期間内のみ。詳細ページとラインナップカードに期間表示
            </p>
          </div>
        </div>

        {/* 貸切募集期間 */}
        <div className="scenario-edit-field">
          <span className="scenario-edit-field__label">貸切募集期間</span>
          <div className="scenario-edit-field__control space-y-2">
            <div className="grid grid-cols-1 gap-2">
              <label className="min-w-0 block space-y-0.5">
                <span className="text-[10px] text-muted-foreground">開始</span>
                <Input type="date" value={formData.booking_start_date || ''}
                  onChange={(e) => setFormData(prev => ({ ...prev, booking_start_date: e.target.value || null }))}
                  className="h-7 w-full min-w-0 max-w-full text-xs" />
              </label>
              <label className="min-w-0 block space-y-0.5">
                <span className="text-[10px] text-muted-foreground">終了</span>
                <Input type="date" value={formData.booking_end_date || ''}
                  onChange={(e) => setFormData(prev => ({ ...prev, booking_end_date: e.target.value || null }))}
                  className="h-7 w-full min-w-0 max-w-full text-xs" />
              </label>
            </div>
            {(formData.booking_start_date || formData.booking_end_date) && (
              <button type="button"
                onClick={() => setFormData(prev => ({ ...prev, booking_start_date: null, booking_end_date: null }))}
                className="text-xs text-red-500 hover:text-red-700">クリア</button>
            )}
            <p className="text-[11px] text-muted-foreground break-words">貸切受付だけの期間。未設定で常時受付</p>
            {(formData.booking_start_date || formData.booking_end_date) && (() => {
              const now = new Date()
              const jstOffset = 9 * 60
              const jstNow = new Date(now.getTime() + (jstOffset + now.getTimezoneOffset()) * 60 * 1000)
              const todayStr = `${jstNow.getFullYear()}-${String(jstNow.getMonth() + 1).padStart(2, '0')}-${String(jstNow.getDate()).padStart(2, '0')}`
              const isOutOfPeriod = (formData.booking_start_date && todayStr < formData.booking_start_date) || (formData.booking_end_date && todayStr > formData.booking_end_date)
              return (
                <p className={`text-[11px] ${isOutOfPeriod ? 'text-orange-600' : 'text-green-600'}`}>
                  {isOutOfPeriod ? '※ 現在は募集期間外です' : '※ 現在は募集期間中です'}
                </p>
              )
            })()}
          </div>
        </div>

        {/* 貸切受付時間枠（平日/土日祝） */}
        <div className="scenario-edit-field">
          <span className="scenario-edit-field__label">貸切時間枠</span>
          <div className="scenario-edit-field__control space-y-2">
            {([
              { label: '平日', field: 'private_booking_time_slots' as const },
              { label: '土日・祝日', field: 'private_booking_time_slots_weekend' as const },
            ] as const).map(({ label, field }) => {
              const slots: string[] = field === 'private_booking_time_slots'
                ? (formData.private_booking_time_slots || [])
                : (formData.private_booking_time_slots_weekend || [])
              const isEmpty = slots.length === 0
              return (
                <div key={field}>
                  <p className="scenario-edit-card__sublabel">{label}</p>
                  <div className="flex gap-2 flex-wrap">
                    {['朝公演', '昼公演', '夜公演'].map((slot) => {
                      const isSelected = slots.includes(slot)
                      return (
                        <button key={slot} type="button"
                          onClick={() => setFormData(prev => {
                            const current: string[] = field === 'private_booking_time_slots'
                              ? (prev.private_booking_time_slots || [])
                              : (prev.private_booking_time_slots_weekend || [])
                            const next = isSelected ? current.filter(s => s !== slot) : [...current, slot]
                            return { ...prev, [field]: next }
                          })}
                          className={`px-3 py-1 text-xs rounded-md border transition-colors ${isSelected ? 'bg-primary text-white border-primary' : 'bg-white text-gray-700 border-gray-300 hover:border-gray-400'}`}>
                          {slot}
                        </button>
                      )
                    })}
                    {field === 'private_booking_time_slots_weekend' && !isEmpty && (
                      <button type="button"
                        onClick={() => setFormData(prev => ({ ...prev, private_booking_time_slots_weekend: [] }))}
                        className="px-2 py-1 text-[11px] text-red-500 hover:text-red-700">
                        クリア（全枠受付にする）
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {isEmpty ? '未選択のため全枠受付（平日・土日祝は別々に設定）' : ''}
                  </p>
                </div>
              )
            })}
          </div>
        </div>

        {/* 作品ごとの貸切開始時刻（QW-20260909-011）。未設定の枠は店舗の営業時間設定 */}
        <div className="scenario-edit-field">
          <span className="scenario-edit-field__label">貸切開始時刻</span>
          <div className="scenario-edit-field__control space-y-2">
            {([
              { label: '平日', bucket: 'weekday' as const },
              { label: '土日・祝日', bucket: 'weekend' as const },
            ] as const).map(({ label, bucket }) => (
              <div key={bucket}>
                <p className="scenario-edit-card__sublabel">{label}</p>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { key: 'morning' as const, name: '朝' },
                    { key: 'afternoon' as const, name: '昼' },
                    { key: 'evening' as const, name: '夜' },
                  ]).map(({ key, name }) => {
                    const value = formData.private_booking_slot_start_times?.[bucket]?.[key] || 'store'
                    return (
                      <label key={key} className="space-y-0.5">
                        <span className="scenario-edit-card__note">{name}</span>
                        <Select
                          value={value}
                          onValueChange={(next) => setFormData(prev => ({
                            ...prev,
                            private_booking_slot_start_times: {
                              weekday: { ...(prev.private_booking_slot_start_times?.weekday || {}) },
                              weekend: { ...(prev.private_booking_slot_start_times?.weekend || {}) },
                              [bucket]: {
                                ...(prev.private_booking_slot_start_times?.[bucket] || {}),
                                [key]: next === 'store' ? null : next,
                              },
                            },
                          }))}
                        >
                          <SelectTrigger className="h-7 w-full text-xs" aria-label={`${label}の${name}の開始時刻`}>
                            <SelectValue placeholder="店舗設定" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="store" className="text-xs">店舗設定</SelectItem>
                            {SCENARIO_START_TIME_OPTIONS.map(time => (
                              <SelectItem key={time} value={time} className="text-xs">{time}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </label>
                    )
                  })}
                </div>
              </div>
            ))}
            <p className="scenario-edit-card__note">「店舗設定」はその店の営業時間設定の開始時刻を使います。前後の公演との間隔や、戦塵のレガストリア等の土日祝夜19:30以降の決まりは、設定した時刻より優先します。</p>
          </div>
        </div>
      </div>

      {/* 作者追加・編集ダイアログ */}
      <Dialog open={isAddAuthorDialogOpen} onOpenChange={(open) => { if (!open) { setNewAuthorName(''); setEditingOldAuthorName(null) } setIsAddAuthorDialogOpen(open) }}>
        <DialogContent fixedSize="form">
          <DialogHeader>
            <DialogTitle>{editingOldAuthorName !== null ? '作者名を編集' : '新しい作者を追加'}</DialogTitle>
            <DialogDescription>
              {editingOldAuthorName !== null 
                ? '変更すると、この作者名を使用している全シナリオに反映されます' 
                : '新しい作者名を入力してください'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label htmlFor="newAuthorName">作者名</Label>
              <Input
                id="newAuthorName"
                value={newAuthorName}
                onChange={(e) => setNewAuthorName(e.target.value)}
                placeholder="例: 山田太郎"
                onKeyDown={(e) => { if (e.key === 'Enter') handleAddAuthor() }}
                autoFocus
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setNewAuthorName(''); setEditingOldAuthorName(null); setIsAddAuthorDialogOpen(false) }}>
              キャンセル
            </Button>
            <Button onClick={handleAddAuthor}>
              {editingOldAuthorName !== null ? '変更' : '追加'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 削除ボタン（既存シナリオの場合のみ表示） */}
      {scenarioId && onDelete && (
        <div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-destructive">シナリオを削除</p>
              <p className="text-xs text-muted-foreground mt-0.5">この操作は取り消せません。関連する公演データは残ります。</p>
            </div>
            <Button variant="destructive" size="sm" onClick={onDelete}>
              <Trash2 className="h-4 w-4 mr-2" />削除
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

