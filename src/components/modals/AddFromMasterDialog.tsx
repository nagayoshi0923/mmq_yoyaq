/**
 * マスタからシナリオを追加するダイアログ
 * @purpose シナリオマスタを検索し、組織シナリオとして追加する
 */
import { useState, useEffect, useMemo } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { scenarioMasterReadApi } from '@/lib/api/scenarioReadApi'
import { organizationScenarioWriteApi } from '@/lib/api/scenarioWriteApi'
import { storeApi } from '@/lib/api/storeApi'
import { kitApi } from '@/lib/api/kitApi'
import { getCurrentOrganizationId } from '@/lib/organization'
import { logger } from '@/utils/logger'
import { toast } from 'sonner'
import { 
  Search, Plus, Clock, Users, CheckCircle, Image as ImageIcon
} from 'lucide-react'

interface ScenarioMaster {
  id: string
  title: string
  author: string | null
  key_visual_url: string | null
  player_count_min: number
  player_count_max: number
  official_duration: number
  genre: string[]
  master_status: 'draft' | 'pending' | 'approved' | 'rejected'
}

interface AddFromMasterDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdded: () => void
  /** 既に組織に追加済みのマスタIDリスト */
  existingMasterIds?: string[]
}

export function AddFromMasterDialog({ 
  open, 
  onOpenChange, 
  onAdded,
  existingMasterIds = []
}: AddFromMasterDialogProps) {
  const [masters, setMasters] = useState<ScenarioMaster[]>([])
  const [loading, setLoading] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [adding, setAdding] = useState<string | null>(null)
  // 「追加」を押したマスタ（参加費とキットの置き場所を聞いてから追加する）
  const [pendingMasterId, setPendingMasterId] = useState<string | null>(null)
  const [feeInput, setFeeInput] = useState('')
  const [kitStoreId, setKitStoreId] = useState('')
  const [stores, setStores] = useState<{ id: string; name: string }[]>([])

  useEffect(() => {
    if (open) {
      fetchMasters()
      fetchStores()
    } else {
      setPendingMasterId(null)
    }
  }, [open])

  const fetchStores = async () => {
    try {
      const list = await storeApi.getAll(false)
      const usable = list
        .filter(s => s.status !== 'closed')
        .map(s => ({ id: s.id, name: s.name }))
      setStores(usable)
      if (usable.length > 0) setKitStoreId(prev => prev || usable[0].id)
    } catch (err) {
      logger.error('Failed to fetch stores:', err)
    }
  }

  const fetchMasters = async () => {
    try {
      setLoading(true)
      
      // pending または approved のマスタを取得（他組織も利用可能）
      const { data, error } = await scenarioMasterReadApi.listForAdd()

      if (error) {
        logger.error('Failed to fetch masters:', error)
        toast.error('マスタの取得に失敗しました')
        return
      }

      setMasters(data || [])
    } catch (err) {
      logger.error('Error fetching masters:', err)
    } finally {
      setLoading(false)
    }
  }

  // フィルタリングと並び順。
  // 公演できない物（【BOOTH】の商品）は出さない。【作者GM】などの付け足し版や括弧で始まる題名は後ろへ回し、
  // キービジュアルのある作品を先に並べる（他店が最初に開いたとき、ふつうの作品から見えるように）
  const filteredMasters = useMemo(() => {
    const term = searchTerm.toLowerCase()
    const list = masters.filter(m => !m.title.startsWith('【BOOTH】')).filter(m =>
      !term ||
      m.title.toLowerCase().includes(term) ||
      (m.author && m.author.toLowerCase().includes(term)) ||
      m.genre?.some(g => g.toLowerCase().includes(term))
    )
    const rank = (m: ScenarioMaster) => (/^[【(（[［]/.test(m.title) ? 2 : 0) + (m.key_visual_url ? 0 : 1)
    return [...list].sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, 'ja'))
  }, [masters, searchTerm])

  // 組織に追加済みかどうか
  const isAlreadyAdded = (masterId: string) => existingMasterIds.includes(masterId)

  const startAdd = (master: ScenarioMaster) => {
    setPendingMasterId(master.id)
    setFeeInput('')
  }

  // マスタを組織シナリオとして追加（参加費は必須。値段の無い作品が予約サイトに仮の値段で出ないように）
  const handleAdd = async (master: ScenarioMaster) => {
    const fee = Number(feeInput.replace(/[,，\s円]/g, ''))
    if (!feeInput.trim() || !Number.isInteger(fee) || fee < 0) {
      toast.error('1人あたりの参加費を円で入力してください（無料なら 0）')
      return
    }
    try {
      setAdding(master.id)
      
      const organizationId = await getCurrentOrganizationId()
      if (!organizationId) {
        toast.error('組織情報が取得できません')
        return
      }

      // organization_scenarios に追加。
      // 貸切は担当GMを決めてから作品の設定でONにする（GMのいない作品の貸切申込を受けないため）
      const { data: inserted, error } = await organizationScenarioWriteApi.insertReturningId({
          organization_id: organizationId,
          scenario_master_id: master.id,
          duration: master.official_duration,
          participation_fee: fee,
          accepts_private_booking: false,
          org_status: 'available'
        })

      if (error) {
        if (error.code === '23505') {
          toast.error('このシナリオは既に追加されています')
        } else {
          logger.error('Failed to add scenario:', error)
          toast.error('追加に失敗しました')
        }
        return
      }

      // キットを選んだ店舗に置く（置かないとスケジュールで「キット未配置」の警告が出続ける）
      if (inserted?.id && kitStoreId) {
        try {
          await kitApi.setKitLocation(inserted.id, 1, kitStoreId)
        } catch (kitErr) {
          logger.warn('Failed to set kit location:', kitErr)
        }
      }

      toast.success(`「${master.title}」を追加しました`, {
        description: '貸切を受けるときは、担当GMを決めてから作品の設定で「貸切受付」をONにしてください。',
      })
      setPendingMasterId(null)
      onAdded()
    } catch (err) {
      logger.error('Error adding scenario:', err)
      toast.error('追加に失敗しました')
    } finally {
      setAdding(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent fixedSize="form" className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>マスタからシナリオを追加</DialogTitle>
          <DialogDescription>
            共通マスタから自組織で公演するシナリオを選んで追加します
          </DialogDescription>
        </DialogHeader>

        {/* 検索 */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input
            placeholder="タイトル、作者、ジャンルで検索..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>

        {/* マスタ一覧 */}
        <div className="flex-1 overflow-y-auto min-h-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary border-t-transparent" />
            </div>
          ) : filteredMasters.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              {searchTerm ? '検索条件に一致するシナリオがありません' : 'シナリオマスタがありません'}
            </div>
          ) : (
            <div className="space-y-2 pr-2">
              {filteredMasters.map((master) => {
                const alreadyAdded = isAlreadyAdded(master.id)
                const isAdding = adding === master.id

                return (
                  <div key={master.id} className="space-y-2">
                  <div 
                    className={`flex items-center gap-4 p-3 rounded-lg border transition-colors ${
                      alreadyAdded ? 'bg-gray-50 opacity-60' : 'hover:bg-gray-50'
                    }`}
                  >
                    {/* サムネイル */}
                    <div className="w-16 h-20 flex-shrink-0 bg-gray-100 rounded overflow-hidden border">
                      {master.key_visual_url ? (
                        <img
                          src={master.key_visual_url}
                          alt={master.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <ImageIcon className="w-6 h-6 text-gray-300" />
                        </div>
                      )}
                    </div>

                    {/* 情報 */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-medium text-gray-900 truncate">{master.title}</h3>
                        {master.master_status === 'approved' && (
                          <Badge variant="default" className="text-xs bg-green-100 text-green-700">
                            承認済
                          </Badge>
                        )}
                        {master.master_status === 'pending' && (
                          <Badge variant="secondary" className="text-xs">
                            申請中
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-gray-600 mb-2">作: {master.author || '不明'}</p>
                      <div className="flex items-center gap-4 text-xs text-gray-500">
                        <span className="flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          {master.player_count_min === master.player_count_max
                            ? `${master.player_count_min}人`
                            : `${master.player_count_min}〜${master.player_count_max}人`}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {Math.floor(master.official_duration / 60)}時間
                          {master.official_duration % 60 > 0 && `${master.official_duration % 60}分`}
                        </span>
                        {master.genre && master.genre.length > 0 && (
                          <span className="flex items-center gap-1">
                            {master.genre.slice(0, 2).map((g, i) => (
                              <Badge key={i} variant="outline" className="text-xs py-0">
                                {g}
                              </Badge>
                            ))}
                            {master.genre.length > 2 && (
                              <span className="text-gray-400">+{master.genre.length - 2}</span>
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 追加ボタン */}
                    <div className="flex-shrink-0">
                      {alreadyAdded ? (
                        <Button variant="ghost" size="sm" disabled className="text-green-600">
                          <CheckCircle className="w-4 h-4 mr-1" />
                          追加済み
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => startAdd(master)}
                          disabled={isAdding || pendingMasterId === master.id}
                        >
                          {isAdding ? (
                            <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
                          ) : (
                            <>
                              <Plus className="w-4 h-4 mr-1" />
                              追加
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                  {pendingMasterId === master.id && !alreadyAdded && (
                    <div className="ml-4 p-3 rounded-lg border bg-gray-50 space-y-3 text-sm">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1 block">
                          <span className="text-xs font-medium text-foreground">1人あたりの参加費（円）<span className="text-red-500">*</span></span>
                          <Input
                            inputMode="numeric"
                            value={feeInput}
                            onChange={(e) => setFeeInput(e.target.value)}
                            placeholder="例: 4000（無料なら 0）"
                            autoFocus
                          />
                        </label>
                        <label className="space-y-1 block">
                          <span className="text-xs font-medium text-foreground">キットを置く店舗</span>
                          <select
                            value={kitStoreId}
                            onChange={(e) => setKitStoreId(e.target.value)}
                            className="w-full h-9 px-2 border border-gray-300 rounded-md bg-white"
                          >
                            {stores.map(s => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        予約サイトに出る値段です。曜日などで変える場合は、追加したあと作品の設定で直せます。
                        貸切は、担当GMを決めてから作品の設定で受付をONにします。
                      </p>
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => setPendingMasterId(null)} disabled={isAdding}>
                          やめる
                        </Button>
                        <Button size="sm" onClick={() => handleAdd(master)} disabled={isAdding}>
                          {isAdding ? (
                            <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
                          ) : 'この内容で追加'}
                        </Button>
                      </div>
                    </div>
                  )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* フッター */}
        <div className="flex justify-between items-center pt-4 border-t">
          <p className="text-sm text-gray-500">
            {filteredMasters.length}件のマスタ
            {existingMasterIds.length > 0 && ` (${existingMasterIds.length}件追加済み)`}
          </p>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            閉じる
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}




