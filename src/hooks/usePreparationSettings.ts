import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/lib/apiClient'
import { useOrganization } from './useOrganization'
import { resolveCleanupMinutes, resolvePreparationMinutes, type PreparationSettings, type PreparationContext } from '../../supabase/functions/_shared/preparation-settings'
/** 準備時間（公演の前に空ける分）を返す。cleanup は片付け時間（公演の後に空ける分） */
export type PreparationResolver = ((context: PreparationContext) => number) & { cleanup: (context: PreparationContext) => number }
export function makePreparationResolver(data: PreparationSettings): PreparationResolver {
  return Object.assign((context: PreparationContext) => resolvePreparationMinutes(data, context), { cleanup: (context: PreparationContext) => resolveCleanupMinutes(data, context) })
}
export function usePreparationSettings() {
  const { organizationId } = useOrganization()
  const client = useQueryClient()
  const queryKey = ['preparation-settings', organizationId]
  const queryFn = () => apiClient.get<PreparationSettings>('/api/schedule?type=preparation-settings')
  const query = useQuery({ queryKey, queryFn, enabled: Boolean(organizationId), staleTime: 30000 })
  const resolve = useCallback((context: PreparationContext) => query.data ? resolvePreparationMinutes(query.data,context) : undefined, [query.data])
  const resolveCleanup = useCallback((context: PreparationContext) => query.data ? resolveCleanupMinutes(query.data,context) : undefined, [query.data])
  const fetch = useCallback(async () => {
    if (!organizationId) throw new Error('組織情報が必要です')
    const data = await client.fetchQuery({ queryKey: ['preparation-settings', organizationId], queryFn: () => apiClient.get<PreparationSettings>('/api/schedule?type=preparation-settings'), staleTime: 0 })
    return makePreparationResolver(data)
  }, [client, organizationId])
  return { ...query, resolve, resolveCleanup, fetch }
}
