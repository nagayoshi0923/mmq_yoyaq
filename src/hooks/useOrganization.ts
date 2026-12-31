/**
 * 組織（マルチテナント）関連の React フック
 * 
 * React Queryでキャッシュし、ページ遷移で再取得しないよう最適化
 */
import { logger } from '@/utils/logger'
import { useCallback, useState, useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { staffSettingsReadApi } from '@/lib/api/settingsReadApi'
import { Sentry } from '@/lib/sentry'
import type { Organization, Staff } from '@/types'
import {
  QUEENS_WALTZ_ORG_ID,
  fetchOrganizationForStaffSession,
  getCurrentOrganizationId,
  getOrganizations,
} from '@/lib/organization'

interface UseOrganizationResult {
  organization: Organization | null
  staff: Staff | null
  organizationId: string | null
  /** この組織情報を取ったときの利用者 ID。利用者が替わった直後は、前の利用者の値が残っていることがある */
  userId: string | null
  isLicenseManager: boolean
  isLoading: boolean
  error: Error | null
  refetch: () => Promise<void>
}

// Query Keys（キャッシュキー）
export const organizationKeys = {
  current: ['organization', 'current'] as const,
}

/**
 * 組織情報を取得する関数（React Query用）
 */
async function fetchOrganizationData(): Promise<{ organization: Organization | null; staff: Staff | null; organizationId: string | null; userId: string | null }> {
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError) {
    Sentry.captureException(authError, {
      level: 'warning',
      tags: { source: 'useOrganization', kind: 'auth-error' },
    })
  }
  if (!user) {
    return { organization: null, staff: null, organizationId: null, userId: null }
  }

  // 見ている組織はサーバー・DB と同じく users.organization_id を正とする。
  // スタッフ行の所属で決めると、マスターが別組織へ切り替えたときに本部のデータが混ざる。
  const [currentOrgId, staffResult] = await Promise.all([
    getCurrentOrganizationId(),
    staffSettingsReadApi.listByUserId(user.id),
  ])
  const { data: staffRows, error: staffError } = staffResult

  if (staffError) {
    Sentry.captureException(staffError, {
      level: 'warning',
      tags: { source: 'useOrganization', kind: 'staff-query-error' },
      extra: { userId: user.id },
    })
    throw staffError
  }

  const staffData = staffRows?.find(row => row.organization_id === currentOrgId) ?? staffRows?.[0] ?? null
  if (!staffData) {
    return { organization: null, staff: null, organizationId: null, userId: user.id }
  }

  const organizationId = currentOrgId ?? staffData.organization_id
  if (!organizationId) {
    logger.warn('useOrganization: staff.organization_id が未設定です', { userId: user.id })
    return { organization: null, staff: staffData as Staff, organizationId: null, userId: user.id }
  }

  // 組織情報を取得（DBのマイグレーションが古くてもコア列までフォールバック）
  const orgData = await fetchOrganizationForStaffSession(organizationId)

  return {
    organization: orgData,
    staff: staffData as Staff,
    organizationId,
    userId: user.id,
  }
}

/**
 * 現在のユーザーの組織情報を取得するフック
 * 
 * React Queryでキャッシュされるため、ページ遷移時に再取得しない
 * - staleTime: 10分（この間は再取得しない）
 * - gcTime: 30分（メモリに保持）
 */
export function useOrganization(): UseOrganizationResult {
  const queryClient = useQueryClient()

  const { data, isLoading, error } = useQuery({
    queryKey: organizationKeys.current,
    queryFn: fetchOrganizationData,
    staleTime: 10 * 60 * 1000, // 10分間はfreshとみなす（再取得しない）
    gcTime: 30 * 60 * 1000, // 30分間メモリに保持
    // 通常はキャッシュを使うが、staff が null の場合は auth 一時失敗等の可能性があるので
    // ページ遷移ごとに再取得して回復チャンスを作る。
    // true だと「古くなったときだけ」再取得になり、ログイン前に入った空の結果が 10 分残って
    // ログイン直後の画面で組織が読めなかった（ダッシュボードの最初の手順が出ない、2026-12-31）。'always' で必ず取り直す
    refetchOnMount: (query) => (query.state.data?.staff ? false : 'always'),
    refetchOnWindowFocus: false, // タブ復帰時も再取得しない
    retry: 1,
  })

  const refetch = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: organizationKeys.current })
  }, [queryClient])

  return {
    organization: data?.organization ?? null,
    staff: data?.staff ?? null,
    organizationId: data?.organizationId ?? null,
    userId: data?.userId ?? null,
    isLicenseManager: data?.organization?.is_license_manager ?? false,
    isLoading,
    error: error as Error | null,
    refetch,
  }
}

interface UseOrganizationsResult {
  organizations: Organization[]
  isLoading: boolean
  error: Error | null
  refetch: () => Promise<void>
}

/**
 * 組織一覧を取得するフック（管理者用）
 */
export function useOrganizations(): UseOrganizationsResult {
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  const fetchOrganizations = useCallback(async () => {
    try {
      setIsLoading(true)
      setError(null)
      const data = await getOrganizations()
      setOrganizations(data)
    } catch (err) {
      logger.error('Failed to fetch organizations:', err)
      setError(err instanceof Error ? err : new Error('Unknown error'))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchOrganizations()
  }, [fetchOrganizations])

  return {
    organizations,
    isLoading,
    error,
    refetch: fetchOrganizations,
  }
}

/**
 * クインズワルツの組織IDかどうかを判定
 */
export function isQueensWaltz(organizationId: string | null): boolean {
  return organizationId === QUEENS_WALTZ_ORG_ID
}

/**
 * ライセンス管理者権限を持つかを判定
 * DB側の is_license_admin() と同等のロジック:
 *   role='license_admin' OR (role='admin' AND organization_id=QW)
 */
export function checkIsLicenseAdmin(
  role: string | undefined | null,
  organizationId: string | undefined | null
): boolean {
  if (role === 'license_admin') return true
  if (role === 'admin' && organizationId === QUEENS_WALTZ_ORG_ID) return true
  return false
}


