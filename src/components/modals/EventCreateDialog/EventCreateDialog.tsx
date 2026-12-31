/**
 * 「新規イベント」の作成画面（無料会・交流会など、マーダーミステリーの作品ではない催し）。
 *
 * 予約サイトは作品を通してしか予約できないので、イベントも作品として登録する（2026-12-31 えいきち「シナリオじゃ無いけどイベントを立てる時どうしたらいいかわからない」）。
 * 作品の入力画面は項目が多く、どこを埋めればよいか分からないため、イベントに要る項目だけを1画面で聞く。
 * 保存の流れは作品の新規作成（ScenarioEditDialogV2）と同じ API・同じ保存値の組み立てを使う。
 */
import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Upload, X } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useOrganization } from '@/hooks/useOrganization'
import { useScenarioMutation } from '@/pages/ScenarioManagement/hooks/useScenarioQuery'
import { buildOrgScenarioPayload, buildScenarioSaveData } from '@/components/modals/ScenarioEditDialogV2/utils/savePayload'
import { upsertOrganizationScenario } from '@/components/modals/ScenarioEditDialogV2/utils/saveOrganizationScenario'
import { organizationScenarioReadApi } from '@/lib/api/scenarioReadApi'
import { scenarioMasterApi } from '@/lib/api/scenarioMasterApi'
import { getCurrentOrganizationId } from '@/lib/organization'
import { uploadImage, validateImageFile } from '@/lib/uploadImage'
import { getSafeErrorMessage } from '@/lib/apiErrorHandler'
import { logger } from '@/utils/logger'
import { showToast } from '@/utils/toast'
import { DEFAULT_EVENT_INPUT, eventToScenarioFormData, validateEventInput, type EventInput } from './eventFormData'

type Props = {
  open: boolean
  onClose: () => void
  /** 保存できたら呼ぶ（一覧の再読み込み用） */
  onCreated?: () => void
}

type EventDraft = Omit<EventInput, 'organizerName'>

function toInt(value: string): number {
  const n = Number(value)
  return Number.isFinite(n) ? Math.trunc(n) : NaN
}

export function EventCreateDialog({ open, onClose, onCreated }: Props) {
  if (!open) return null
  return <EventCreateDialogBody onClose={onClose} onCreated={onCreated} />
}

function EventCreateDialogBody({ onClose, onCreated }: Omit<Props, 'open'>) {
  const queryClient = useQueryClient()
  const scenarioMutation = useScenarioMutation()
  const { user } = useAuth()
  const { organization } = useOrganization()
  // 承認の API はライセンス管理者（license_admin）だけを通す。店舗の管理者（admin）は申請まで
  const canApproveSelf = user?.role === 'license_admin'

  const [draft, setDraft] = useState<EventDraft>({ ...DEFAULT_EVENT_INPUT })
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)

  const set = <K extends keyof EventDraft>(key: K, value: EventDraft[K]) => {
    setDraft(prev => ({ ...prev, [key]: value }))
    setError(null)
  }

  const handleImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const validation = validateImageFile(file, 20)
    if (!validation.valid) {
      showToast.error(validation.error || '画像を読み込めませんでした')
      return
    }
    setUploading(true)
    try {
      const result = await uploadImage(file, 'key-visuals')
      if (result) set('keyVisualUrl', result.url)
      else showToast.error('画像のアップロードに失敗しました')
    } catch (err) {
      logger.error('イベント画像のアップロードエラー:', err)
      showToast.error('画像のアップロードに失敗しました')
    } finally {
      setUploading(false)
      if (imageInputRef.current) imageInputRef.current.value = ''
    }
  }

  const handleSave = async () => {
    if (saving) return
    const input: EventInput = { ...draft, organizerName: organization?.name || '' }
    const invalid = validateEventInput(input)
    if (invalid) {
      setError(invalid)
      return
    }
    setSaving(true)
    try {
      const organizationId = await getCurrentOrganizationId()
      if (!organizationId) throw new Error('組織を確認できないため保存できません。画面を開き直してください。')

      const formData = eventToScenarioFormData(input)
      const scenarioData = {
        ...buildScenarioSaveData(formData, formData.title, 'available', new Date().toISOString()),
        // 0円（無料）を既定の3,000円に置き換えない
        participation_fee: input.participationFee,
      }
      const created = await scenarioMutation.mutateAsync({ scenario: scenarioData as never, isEdit: false })
      const masterId = (created as { scenario_master_id?: string } | null)?.scenario_master_id
      if (!masterId) throw new Error('イベントは作成されましたが、内容を読み直せませんでした。シナリオ管理の一覧で確かめてください。')

      const { data: existing, error: existingError } = await organizationScenarioReadApi.findIdByMaster(masterId, organizationId)
      if (existingError) throw existingError
      const payload = {
        ...buildOrgScenarioPayload({ organizationId, masterId, scenarioData, formData, saveStatus: 'available', sourcePayload: {} }),
        // イベントはキットを使わない（スケジュールの「キット未配置」警告の対象外になる）
        kit_count: 0,
      }
      await upsertOrganizationScenario({ organizationId, existingId: existing?.id ?? null, payload, formData })

      // 予約サイトに出すには MMQ の承認が要る。申請までここで済ませ、運営（クインズワルツ）なら承認もする
      let approved = false
      let submitted = false
      try {
        await scenarioMasterApi.publish(masterId)
        submitted = true
        if (canApproveSelf) {
          await scenarioMasterApi.approve(masterId)
          approved = true
        }
      } catch (reviewErr) {
        logger.warn('イベントの申請・承認エラー（イベント自体は保存済み）:', reviewErr)
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['org-scenarios', 'list'], refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['org-scenarios-options'], refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: ['scenarios'], refetchType: 'all' }),
      ])
      if (!submitted) {
        showToast.warning(`「${formData.title}」を作りました`, 'MMQへの申請ができませんでした。シナリオ管理の一覧の「マスタ承認」欄から申請してください')
      } else {
        showToast.success(
          `「${formData.title}」を作りました`,
          approved
            ? '次はスケジュール管理で公演を追加し、このイベントを選んでください'
            : 'MMQへ申請しました。承認されると予約サイトに出ます。そのあいだにスケジュール管理で日にちを入れられます',
        )
      }
      onCreated?.()
      onClose()
    } catch (err) {
      logger.error('イベント作成エラー:', err)
      setError(getSafeErrorMessage(err, 'イベントを保存できませんでした。時間をおいてもう一度お試しください。'))
    } finally {
      setSaving(false)
    }
  }

  const fee = draft.participationFee

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !saving) onClose() }}>
      <DialogContent fixedSize="form" className="max-w-xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>新規イベント</DialogTitle>
          <DialogDescription>
            無料会・交流会など、作品ではない催しをお客様に予約してもらうときに使います。ここで作ったイベントは、スケジュール管理の公演追加で選べるようになります。
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto min-h-0 space-y-4 pr-1">
          <div className="space-y-1">
            <Label htmlFor="event-title">イベント名（必須）</Label>
            <Input id="event-title" value={draft.title} onChange={(e) => set('title', e.target.value)} placeholder="例: 初心者向け 無料体験会" />
          </div>

          <div className="space-y-1">
            <Label htmlFor="event-description">説明</Label>
            <Textarea id="event-description" rows={4} value={draft.description} onChange={(e) => set('description', e.target.value)} placeholder="何をする会か、持ち物、対象の方など" />
          </div>

          <div className="space-y-1">
            <Label>画像</Label>
            <div className="flex items-center gap-3">
              {draft.keyVisualUrl ? (
                <div className="relative h-24 w-[68px] overflow-hidden rounded-md border bg-muted">
                  <img src={draft.keyVisualUrl} alt="" className="h-full w-full object-cover" />
                  <button type="button" aria-label="画像を外す" className="absolute right-0.5 top-0.5 rounded-sm bg-background/80 p-0.5" onClick={() => set('keyVisualUrl', '')}>
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : null}
              <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={handleImage} />
              <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => imageInputRef.current?.click()}>
                <Upload className="mr-1 h-4 w-4" />{uploading ? 'アップロード中…' : draft.keyVisualUrl ? '画像を変える' : '画像を選ぶ'}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">縦長（3:4くらい）の画像が予約サイトでいちばんきれいに出ます。あとからでも入れられます。</p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="event-duration">時間（分）</Label>
              <Input id="event-duration" type="number" inputMode="numeric" min={15} step={15} value={Number.isNaN(draft.durationMinutes) ? '' : draft.durationMinutes} onChange={(e) => set('durationMinutes', toInt(e.target.value))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="event-min">最少人数</Label>
              <Input id="event-min" type="number" inputMode="numeric" min={1} value={Number.isNaN(draft.playerCountMin) ? '' : draft.playerCountMin} onChange={(e) => set('playerCountMin', toInt(e.target.value))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="event-max">最大人数</Label>
              <Input id="event-max" type="number" inputMode="numeric" min={1} value={Number.isNaN(draft.playerCountMax) ? '' : draft.playerCountMax} onChange={(e) => set('playerCountMax', toInt(e.target.value))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="event-fee">参加費（円）</Label>
              <Input id="event-fee" type="number" inputMode="numeric" min={0} step={100} value={Number.isNaN(fee) ? '' : fee} onChange={(e) => set('participationFee', toInt(e.target.value))} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            参加費は{Number.isNaN(fee) ? '未入力' : fee === 0 ? '無料' : `${fee.toLocaleString()}円`}で予約サイトに出ます。貸切の申込は受け付けません。新作の欄には出さず、トップの「キャンペーン」欄に並びます。
          </p>

          <div className="rounded-md bg-muted/60 p-3 text-xs text-muted-foreground space-y-1">
            <p className="font-medium text-foreground">作ったあとの流れ</p>
            <p>1. スケジュール管理で日付と店舗のマスを押し、種類「オープン」で公演を追加して、このイベントを選ぶ</p>
            <p>2. 追加した公演のカードの「非公開」を押して「公開」にする</p>
            {!canApproveSelf && <p>※ 作ったイベントは、MMQ運営の承認が済むまで予約サイトに出ません（申請はここで自動で行います）</p>}
          </div>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>やめる</Button>
          <Button onClick={handleSave} disabled={saving || uploading}>{saving ? '作成中…' : 'イベントを作る'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
