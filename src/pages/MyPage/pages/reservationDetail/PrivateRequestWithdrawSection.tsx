/**
 * 予約詳細の「変更・取り下げ」の「申込を取り下げる」（店舗の返事待ちの貸切申込）。
 * マイページの貸切カードの「操作」・グループページと同じ WithdrawRequestDialog を出し、
 * グループを残す（既定。候補日を直して申し込み直せる）か、グループも閉じるかを選ぶ（2026-10-20 社長決定）。
 * グループの無い直接申込は選択肢を出さず、従来どおり取り下げるだけ。
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { readPrivateGroup } from '@/lib/privateGroupRead'
import { getErrorMessage } from '@/lib/errorFields'
import { logger } from '@/utils/logger'
import { useWithdrawPrivateRequestMutation } from '../../hooks/useReservationDetailQuery'
import { WithdrawRequestDialog } from '../../components/PrivateBookingCards/WithdrawRequestDialog'
import { SECONDARY_BUTTON } from './detailParts'

interface PrivateRequestWithdrawSectionProps {
  reservationId: string
  /** 紐づく貸切グループ（直接申込は null） */
  groupId: string | null
  /** 取り下げたあと（画面の移動）。groupKept: 申込だけ取り下げてグループは残した */
  onDone: (detail: { groupKept: boolean }) => void
}

/** 自分以外の参加メンバーの人数（「メンバー N 名に知らせます」）。読めなければ人数なしの文面にする */
function useWithdrawGroupMembers(groupId: string | null) {
  return useQuery({
    queryKey: ['reservation-detail', 'withdraw-group', groupId ?? ''],
    enabled: Boolean(groupId),
    staleTime: 30_000,
    queryFn: async () => {
      const snapshot = await readPrivateGroup({ groupId })
      const joined = (snapshot.group.members ?? []).filter(member => member.status === 'joined')
      return { otherMembers: Math.max(0, joined.length - 1) }
    },
  })
}

export function PrivateRequestWithdrawSection({ reservationId, groupId, onDone }: PrivateRequestWithdrawSectionProps) {
  const [open, setOpen] = useState(false)
  const hasGroup = Boolean(groupId)
  const members = useWithdrawGroupMembers(groupId)
  const withdraw = useWithdrawPrivateRequestMutation(reservationId, detail => {
    toast.success(detail.groupKept ? '申込を取り下げました。候補日を直してもう一度申し込めます' : '申込を取り下げました')
    onDone(detail)
  })

  return (
    <>
      <div className="space-y-2" data-testid="private-request-withdraw">
        <button type="button" className={SECONDARY_BUTTON} onClick={() => setOpen(true)} data-testid="private-request-withdraw-open">
          申込を取り下げる
        </button>
        <p className="text-xs text-muted-foreground">
          {hasGroup
            ? '日程確定前なのでキャンセル料はかかりません。グループを残すか、一緒に閉じるかを選べます。'
            : '日程確定前なのでキャンセル料はかかりません。'}
        </p>
      </div>
      <WithdrawRequestDialog
        open={open}
        onOpenChange={setOpen}
        hasGroup={hasGroup}
        otherMembers={members.data?.otherMembers ?? 0}
        onConfirm={async mode => {
          try {
            await withdraw.mutateAsync({ keepGroup: hasGroup && mode === 'keep_group' })
          } catch (error) {
            logger.error('貸切申込の取り下げに失敗しました', error)
            toast.error(getErrorMessage(error) || '申込を取り下げられませんでした')
            throw error
          }
        }}
      />
    </>
  )
}
