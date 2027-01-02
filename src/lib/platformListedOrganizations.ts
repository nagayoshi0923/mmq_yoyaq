/**
 * MMQ 全体の案内（MMQトップ・作品一覧・作品の全体ページ・参加店舗一覧など）に載せてよい店 = 承認済み（2027-01-03 えいきち決定）
 *
 * 承認前（none / pending）の店のページ（/{店}）はお客様にも見えるが、MMQ 全体の案内には載せない。
 * 公開停止（suspended）の店はデータベースの側でお客様から見えない。
 */
import { platformPageReadApi } from '@/lib/api/platformPageReadApi'
import { logger } from '@/utils/logger'

/** 承認済みで稼働中の店の id。読めなかったときは null（呼び出し側は絞らずに出す） */
export async function fetchPlatformListedOrganizationIds(): Promise<Set<string> | null> {
  try {
    const { data, error } = await platformPageReadApi.listActiveOrganizations()
    if (error) {
      logger.error('MMQ全体に載せる店の取得に失敗', error)
      return null
    }
    return new Set((data ?? []).map((o: { id: string }) => o.id))
  } catch (e) {
    logger.error('MMQ全体に載せる店の取得に失敗', e)
    return null
  }
}
