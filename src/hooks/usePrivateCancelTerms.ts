/**
 * 貸切の取消の案内に使う数字を、申し込む店舗の公開規定から読む（#1067）。
 * 店舗が決まっていない・読めない・店舗ごとに違うときは null（案内は数字を出さない文になる）。
 */
import { useQuery } from '@tanstack/react-query'
import { fetchPublicCancellationPolicies } from '@/lib/publicCancellationPolicy'
import { commonPrivateCancelTerms, type PrivateCancelTerms } from '@/lib/privateCancelNotice'

export function usePrivateCancelTerms(organizationSlug: string | null | undefined, storeIds: ReadonlyArray<string>): PrivateCancelTerms | null {
  const ids = [...new Set(storeIds.filter(Boolean))].sort()
  const { data } = useQuery({
    queryKey: ['private-cancel-terms', organizationSlug ?? null, ids.join(',')],
    enabled: Boolean(organizationSlug) && ids.length > 0,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const lists = await Promise.all(ids.map(storeId => fetchPublicCancellationPolicies({ organizationSlug: organizationSlug!, storeId })))
      return commonPrivateCancelTerms(lists.flat())
    },
  })
  return data ?? null
}
