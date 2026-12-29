import React, { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Landmark, Plus, Scale, Trash2, Wallet } from 'lucide-react'
import { StatCard } from '@/components/patterns/stat'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { monthlyActualExpensesApi, type MonthlyActualExpense } from '@/lib/api/monthlyActualExpensesApi'
import { showToast } from '@/utils/toast'
import { logger } from '@/utils/logger'
import { isWholeMonths, monthsInRange, parseExpenseLines } from '../utils/actualExpenses'

interface ActualExpensesSectionProps {
  dateRange: { startDate: string; endDate: string }
  /** 総売上（調整込み） */
  totalRevenue: number
  /** 見込みの支出合計（変動費＋固定費） */
  estimatedExpenses: number
  /** 店舗で絞り込んでいるか（実績は組織全体なので比べられない） */
  isStoreFiltered: boolean
}

const yen = (amount: number) => new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY', minimumFractionDigits: 0 }).format(amount)
const monthLabel = (month: string) => `${Number(month.slice(0, 4))}年${Number(month.slice(5, 7))}月`
const signedYen = (amount: number) => `${amount > 0 ? '+' : amount < 0 ? '−' : '±'}${yen(Math.abs(amount))}`

const queryKey = (startDate: string, endDate: string) => ['monthly-actual-expenses', startDate, endDate]

/**
 * 売上ページ: 見込みの支出（公演から計算）と、実際の出金（銀行の実績、月ごとに入力）を並べる。
 */
export const ActualExpensesSection: React.FC<ActualExpensesSectionProps> = ({ dateRange, totalRevenue, estimatedExpenses, isStoreFiltered }) => {
  const { startDate, endDate } = dateRange
  const months = useMemo(() => monthsInRange(startDate, endDate), [startDate, endDate])
  const [dialogOpen, setDialogOpen] = useState(false)

  const { data: rows = [], isLoading, error } = useQuery<MonthlyActualExpense[]>({
    queryKey: queryKey(startDate, endDate),
    queryFn: () => monthlyActualExpensesApi.list(startDate, endDate),
    enabled: Boolean(startDate && endDate),
    retry: false,
    staleTime: 60 * 1000,
  })

  if (!startDate || !endDate) return null
  if (error) {
    // 管理者以外は RPC が断る。欄ごと出さない（ほかの集計は見られる）
    logger.warn('実際の出金を読めません', error)
    return null
  }

  const enteredMonths = new Set(rows.map(row => row.month))
  const missingMonths = months.filter(month => !enteredMonths.has(month))
  const actualTotal = rows.reduce((sum, row) => sum + row.amount, 0)
  const hasActual = rows.length > 0
  const comparable = hasActual && missingMonths.length === 0 && !isStoreFiltered
  const difference = actualTotal - estimatedExpenses
  const byCategory = [...rows.reduce((map, row) => map.set(row.category, (map.get(row.category) ?? 0) + row.amount), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1])

  const notes: string[] = []
  if (isStoreFiltered) notes.push('実際の出金は組織全体の金額です。店舗で絞り込んでいるときは比べられません。')
  if (hasActual && missingMonths.length > 0) notes.push(`${missingMonths.map(monthLabel).join('・')}の実際の出金がまだ入っていません。`)
  if (hasActual && !isWholeMonths(startDate, endDate)) notes.push('期間が月の途中までです。実際の出金は月全体の金額で入っています。')

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm">見込みと実績</p>
        <Button size="sm" variant="outline" onClick={() => setDialogOpen(true)}>
          <Plus className="h-4 w-4 mr-1" aria-hidden="true" />
          実際の出金を入力
        </Button>
      </div>

      {isLoading ? (
        <Card className="shadow-none border"><CardContent className="p-4 text-muted-foreground">読み込み中...</CardContent></Card>
      ) : (
        <div className="grid gap-2 sm:gap-2 md:gap-3 grid-cols-1 sm:grid-cols-3">
          <StatCard
            label="見込みの支出"
            icon={Scale}
            value={yen(estimatedExpenses)}
            sub="公演から計算したライセンス料・GM報酬＋店舗の固定費・入力した制作費と調整"
          />
          <StatCard
            label="実際の出金（銀行）"
            icon={Landmark}
            value={hasActual ? yen(actualTotal) : '未入力'}
            sub={hasActual ? (
              <div className="space-y-0.5 max-h-24 overflow-y-auto">
                {byCategory.map(([category, amount]) => (
                  <div key={category} className="flex justify-between gap-1 py-0.5">
                    <span className="truncate">{category}</span>
                    <span className="whitespace-nowrap flex-shrink-0">{yen(amount)}</span>
                  </div>
                ))}
              </div>
            ) : '銀行口座の実際の出金（口座間の移動を除く）を月ごとに入れると、見込みと比べられます'}
          />
          <StatCard
            label="実績との差・実績での利益"
            icon={Wallet}
            tone={comparable ? (totalRevenue - actualTotal >= 0 ? 'success' : 'destructive') : 'default'}
            value={comparable ? yen(totalRevenue - actualTotal) : '—'}
            sub={comparable ? (
              <>
                総売上 − 実際の出金
                <br />
                実際の出金は見込みより {signedYen(difference)}
              </>
            ) : '実際の出金が期間のすべての月に入ると出ます'}
          />
        </div>
      )}
      {notes.length > 0 && (
        <div className="space-y-0.5 text-muted-foreground">
          {notes.map(note => <p key={note} className="text-xs">{note}</p>)}
        </div>
      )}

      <ActualExpensesDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        months={months}
        rows={rows}
        dateRange={dateRange}
      />
    </div>
  )
}

interface DraftRow { category: string; amount: string; note: string }

const toDraft = (rows: MonthlyActualExpense[], month: string): DraftRow[] =>
  rows.filter(row => row.month === month).map(row => ({ category: row.category, amount: String(row.amount), note: row.note ?? '' }))

const ActualExpensesDialog: React.FC<{
  open: boolean
  onOpenChange: (open: boolean) => void
  months: string[]
  rows: MonthlyActualExpense[]
  dateRange: { startDate: string; endDate: string }
}> = ({ open, onOpenChange, months, rows, dateRange }) => {
  const queryClient = useQueryClient()
  const defaultMonth = months[0] ?? ''
  const [month, setMonth] = useState(defaultMonth)
  const [draft, setDraft] = useState<DraftRow[]>([])
  const [pasteText, setPasteText] = useState('')
  const [pasteErrors, setPasteErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    const initial = months.includes(month) ? month : defaultMonth
    setMonth(initial)
    setDraft(toDraft(rows, initial))
    setPasteText('')
    setPasteErrors([])
    // 開いたときだけ初期化する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const changeMonth = (next: string) => {
    setMonth(next)
    setDraft(toDraft(rows, next))
    setPasteErrors([])
  }

  const applyPaste = () => {
    const { items, errors } = parseExpenseLines(pasteText)
    setPasteErrors(errors)
    if (items.length > 0) setDraft(items.map(item => ({ category: item.category, amount: String(item.amount), note: item.note ?? '' })))
  }

  const total = draft.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
  const invalid = draft.some(row => !row.category.trim() || !/^\d+$/.test(row.amount.trim()))
  const duplicated = new Set(draft.map(row => row.category.trim())).size !== draft.length

  const save = async () => {
    if (!month || invalid || duplicated) return
    setSaving(true)
    try {
      await monthlyActualExpensesApi.saveMonth(month, draft.map(row => ({
        category: row.category.trim(),
        amount: Number(row.amount.trim()),
        note: row.note.trim() || null,
      })))
      await queryClient.invalidateQueries({ queryKey: ['monthly-actual-expenses'] })
      showToast.success(`${monthLabel(month)}の実際の出金を保存しました`)
      onOpenChange(false)
    } catch (e) {
      logger.error('実際の出金の保存に失敗', e)
      showToast.error('保存できませんでした。管理者でログインしているか確かめてください')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>実際の出金を入力</DialogTitle>
          <DialogDescription>
            銀行口座から実際に出たお金（口座間の移動を除く）を、月ごと・項目ごとに入れます。保存すると、その月の内容はこの一覧で置き換わります。
            期間：{dateRange.startDate} 〜 {dateRange.endDate}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1">
            <Label>月</Label>
            <Select value={month} onValueChange={changeMonth}>
              <SelectTrigger><SelectValue placeholder="月を選ぶ" /></SelectTrigger>
              <SelectContent>
                {months.map(m => <SelectItem key={m} value={m}>{monthLabel(m)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="actual-expenses-paste">表から貼り付け（任意）</Label>
            <Textarea
              id="actual-expenses-paste"
              rows={4}
              value={pasteText}
              onChange={e => setPasteText(e.target.value)}
              placeholder={'1行に1項目。「項目 金額 メモ」をタブ・カンマ・空白で区切る\n家賃\t440,000\nGM報酬\t1,200,000\n備品・消耗品\t85,000'}
            />
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={applyPaste} disabled={!pasteText.trim()}>下の一覧に読み込む</Button>
            </div>
            {pasteErrors.length > 0 && (
              <div className="space-y-0.5 text-destructive">
                {pasteErrors.map(message => <p key={message} className="text-xs">{message}</p>)}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label>{month ? `${monthLabel(month)}の項目` : '項目'}</Label>
            {draft.length === 0 && <p className="text-xs text-muted-foreground">まだ項目がありません。貼り付けるか、「項目を足す」で入れてください。</p>}
            {draft.map((row, index) => (
              <div key={index} className="grid grid-cols-[1fr_8rem_1fr_auto] gap-2 items-center">
                <Input aria-label="項目" placeholder="項目（例: 家賃）" value={row.category}
                  onChange={e => setDraft(d => d.map((r, i) => i === index ? { ...r, category: e.target.value } : r))} />
                <Input aria-label="金額" inputMode="numeric" placeholder="金額" value={row.amount}
                  onChange={e => setDraft(d => d.map((r, i) => i === index ? { ...r, amount: e.target.value.replace(/[^\d]/g, '') } : r))} />
                <Input aria-label="メモ" placeholder="メモ（任意）" value={row.note}
                  onChange={e => setDraft(d => d.map((r, i) => i === index ? { ...r, note: e.target.value } : r))} />
                <Button size="icon" variant="ghost" aria-label="この項目を外す" onClick={() => setDraft(d => d.filter((_, i) => i !== index))}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
            <div className="flex items-center justify-between">
              <Button size="sm" variant="outline" onClick={() => setDraft(d => [...d, { category: '', amount: '', note: '' }])}>
                <Plus className="h-4 w-4 mr-1" aria-hidden="true" />項目を足す
              </Button>
              <p className="text-sm">合計 {yen(total)}</p>
            </div>
            {duplicated && <p className="text-xs text-destructive">同じ項目名が2つあります。まとめるか名前を分けてください。</p>}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>閉じる</Button>
          <Button onClick={save} disabled={saving || !month || invalid || duplicated}>
            {saving ? '保存中...' : draft.length === 0 ? 'この月を空にして保存' : '保存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
