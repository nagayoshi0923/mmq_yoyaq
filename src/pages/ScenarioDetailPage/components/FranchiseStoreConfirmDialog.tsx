import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

type StoreInfo = { id: string; name: string; address?: string | null }

interface FranchiseStoreConfirmDialogProps {
  open: boolean
  stores: StoreInfo[]
  onOpenChange: (open: boolean) => void
  /** 埼玉大宮店を含めたまま申込の確認へ進む */
  onProceed: () => void
  /** 埼玉大宮店を希望店舗から外して、候補を選び直す */
  onRemove: () => void
}

/**
 * 希望店舗に埼玉大宮店（フランチャイズ店）が入ったまま貸切リクエストへ進むときの確認（2026-12-17 えいきち指示）。
 * 都内の店舗と離れているため、知らずに大宮で申し込むのを防ぐ。
 */
export function FranchiseStoreConfirmDialog({ open, stores, onOpenChange, onProceed, onRemove }: FranchiseStoreConfirmDialogProps) {
  const names = stores.map((s) => s.name).join('・')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" data-testid="franchise-store-confirm">
        <DialogHeader>
          <DialogTitle>希望店舗に{names}が入っています</DialogTitle>
          <DialogDescription>
            {names}での開催になる場合があります。{names}でもよろしいですか？
          </DialogDescription>
        </DialogHeader>
        {stores.some((s) => s.address) && (
          <ul className="space-y-1 text-sm">
            {stores.filter((s) => s.address).map((s) => (
              <li key={s.id}>
                <span className="font-medium">{s.name}</span>
                <span className="text-muted-foreground">：{s.address}</span>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={onRemove}>
            {names}を外す
          </Button>
          <Button type="button" className="bg-purple-600 hover:bg-purple-700" onClick={onProceed}>
            {names}も含めて進む
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
