/**
 * 作品編集の「カテゴリ」欄（追加・名前変更・削除のダイアログ込み）。基本情報の必須項目の近くに置くため GameInfoSectionV2 から切り出した（2027-01-01）。
 */
import { useState, useMemo } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MultiSelect } from '@/components/ui/multi-select'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Trash2 } from 'lucide-react'
import type { ScenarioFormData } from '@/components/modals/ScenarioEditDialogV2/types'
import { useOrgScenariosForOptions } from '@/pages/ScenarioManagement/hooks/useOrgScenariosForOptions'
import { showToast } from '@/utils/toast'
import { orgMasterApi } from '@/lib/api/orgMasterApi'
import { getCurrentOrganizationId } from '@/lib/organization'
import { useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog } from '@/components/patterns/modal'

export function ScenarioCategoryField({ formData, setFormData, labelWidthClass = 'w-[72px]' }: {
  formData: ScenarioFormData
  setFormData: React.Dispatch<React.SetStateAction<ScenarioFormData>>
  labelWidthClass?: string
}) {
  const [isAddCategoryDialogOpen, setIsAddCategoryDialogOpen] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [editingOldCategoryName, setEditingOldCategoryName] = useState<string | null>(null) // nullなら新規追加モード
  const [isDeleteCategoryConfirmOpen, setIsDeleteCategoryConfirmOpen] = useState(false)
  const queryClient = useQueryClient()

  // organization_categories テーブルからカテゴリ情報を取得（sort_order 順）
  const { genres: orgGenres } = useOrgScenariosForOptions()
  
  // テーブルのカテゴリ + 現在のフォームデータ内のカテゴリをマージ
  const allGenreOptions = useMemo(() => {
    const genreMap = new Map<string, { id: string, name: string }>()
    // テーブルから取得したカテゴリ（sort_order 順）
    orgGenres.forEach(genre => {
      genreMap.set(genre, { id: genre, name: genre })
    })
    // フォームデータ内のカテゴリも追加（テーブルに未登録のものがあれば）
    if (formData.genre && Array.isArray(formData.genre)) {
      formData.genre.forEach(genre => {
        if (genre && !genreMap.has(genre)) {
          genreMap.set(genre, { id: genre, name: genre })
        }
      })
    }
    return Array.from(genreMap.values())
  }, [orgGenres, formData.genre])

  // カテゴリを organization_categories テーブルに自動登録
  const ensureCategoryInTable = async (name: string) => {
    try {
      const orgId = await getCurrentOrganizationId()
      if (!orgId) return
      // ON CONFLICT で重複は無視
      await orgMasterApi.ensureCategory(orgId, name)
      // キャッシュ更新
      queryClient.invalidateQueries({ queryKey: ['org-categories'] })
    } catch {
      // テーブル登録失敗は致命的ではないので無視
    }
  }

  const handleAddCategory = async () => {
    if (!newCategoryName.trim()) {
      showToast.warning('カテゴリ名を入力してください')
      return
    }
    const trimmedName = newCategoryName.trim()
    const currentGenres = formData.genre || []

    if (editingOldCategoryName !== null && editingOldCategoryName !== trimmedName) {
      // 編集モード: 現在のシナリオのカテゴリ名を置換するだけ
      // 保存時に organization_scenarios.override_genre に保存される
      setFormData(prev => ({
        ...prev,
        genre: (prev.genre || []).map(g => g === editingOldCategoryName ? trimmedName : g)
      }))
      showToast.success(`カテゴリ名を「${trimmedName}」に変更しました（保存ボタンで反映）`)
    } else if (editingOldCategoryName === null) {
      // 新規追加モード
      if (!currentGenres.includes(trimmedName)) {
        setFormData(prev => ({ ...prev, genre: [...currentGenres, trimmedName] }))
      }
      // テーブルにも自動登録
      await ensureCategoryInTable(trimmedName)
    }
    setNewCategoryName('')
    setEditingOldCategoryName(null)
    setIsAddCategoryDialogOpen(false)
  }

  const handleDeleteCategory = () => {
    if (!editingOldCategoryName) return
    setIsDeleteCategoryConfirmOpen(true)
  }

  const runDeleteCategory = () => {
    setFormData(prev => ({
      ...prev,
      genre: (prev.genre || []).filter(g => g !== editingOldCategoryName)
    }))
    showToast.success(`カテゴリ「${editingOldCategoryName}」を削除しました（保存ボタンで反映）`)
    setNewCategoryName('')
    setEditingOldCategoryName(null)
    setIsAddCategoryDialogOpen(false)
  }

  return (
    <>
        <div className="flex items-start gap-3">
          <span className={`text-xs text-muted-foreground ${labelWidthClass} shrink-0 text-right pt-1.5`}>カテゴリ</span>
          <div className="flex-1 min-w-0">
            <MultiSelect options={allGenreOptions} selectedValues={formData.genre || []}
              onSelectionChange={(values) => setFormData(prev => ({ ...prev, genre: values }))}
              placeholder="カテゴリを選択" showBadges={true} emptyText="カテゴリが見つかりません"
              emptyActionLabel="+ カテゴリを追加"
              onEmptyAction={() => { setEditingOldCategoryName(null); setNewCategoryName(''); setIsAddCategoryDialogOpen(true) }}
              onEditOption={(value) => { setEditingOldCategoryName(value); setNewCategoryName(value); setIsAddCategoryDialogOpen(true) }} />
          </div>
        </div>


      {/* カテゴリ追加・編集ダイアログ */}
      <Dialog open={isAddCategoryDialogOpen} onOpenChange={(open) => { if (!open) { setNewCategoryName(''); setEditingOldCategoryName(null) } setIsAddCategoryDialogOpen(open) }}>
        <DialogContent fixedSize="form">
          <DialogHeader>
            <DialogTitle>{editingOldCategoryName !== null ? 'カテゴリ名を編集' : '新しいカテゴリを追加'}</DialogTitle>
            <DialogDescription>
              {editingOldCategoryName !== null 
                ? '変更すると、このカテゴリを使用している全シナリオに反映されます' 
                : '新しいカテゴリ名を入力してください'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label htmlFor="newCategoryName">カテゴリ名</Label>
              <Input
                id="newCategoryName"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="例: アドベンチャー"
                onKeyDown={(e) => { if (e.key === 'Enter') handleAddCategory() }}
                autoFocus
              />
            </div>
          </div>
          <DialogFooter className="flex justify-between">
            <div>
              {editingOldCategoryName !== null && (
                <Button variant="destructive" size="sm" onClick={handleDeleteCategory}>
                  <Trash2 className="h-3.5 w-3.5 mr-1" />
                  削除
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => { setNewCategoryName(''); setEditingOldCategoryName(null); setIsAddCategoryDialogOpen(false) }}>
                キャンセル
              </Button>
              <Button onClick={handleAddCategory}>
                {editingOldCategoryName !== null ? '変更' : '追加'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* カテゴリ削除確認ダイアログ */}
      <ConfirmDialog
        open={isDeleteCategoryConfirmOpen}
        onOpenChange={setIsDeleteCategoryConfirmOpen}
        title={`カテゴリ「${editingOldCategoryName ?? ''}」をこのシナリオから削除しますか？`}
        confirmLabel="削除する"
        variant="destructive"
        onConfirm={runDeleteCategory}
      />
    </>
  )
}
