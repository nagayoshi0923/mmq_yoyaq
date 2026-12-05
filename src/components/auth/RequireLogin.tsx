import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { LoadingScreen } from '@/components/layout/LoadingScreen'
import { buildAuthUrl } from '@/lib/authReturn'

/**
 * ログインが要る画面（マイページなど）の入口。
 * - ログイン状態の確認中: 「読み込み中」を出す（ゲスト扱いで中身を描かない）
 * - 未ログイン確定（セッション無し・期限切れ）: ログイン画面へ。戻り先に今の URL を載せる
 * - ログイン済み: そのまま表示
 *
 * isInitialized を使う理由: loading は 1.2 秒のタイムアウトでも false になり、
 * そのあとで user が入ることがある（モバイル Safari）。確認が本当に終わるまでは送らない。
 * URL ハッシュにトークンが残っている間は、セッションの組み立て直し中なので待つ。
 * 2026-10-20 社長の公開前点検「ログイン切れで /mypage を開くと『ゲスト さん』『予約がありません』」で追加。
 * #1137: 使えないトークンが URL に残ったままだと読み込み中が終わらないため、確認後 8 秒で待つのをやめてログイン画面へ送る。
 */
const PENDING_TOKEN_WAIT_MS = 8000

export function RequireLogin({ children, loadingMessage = '読み込み中...' }: { children: ReactNode; loadingMessage?: string }) {
  const { user, isInitialized } = useAuth()
  const location = useLocation()
  const hasPendingAuthToken = typeof window !== 'undefined' && window.location.hash.includes('access_token=')
  const [tokenWaitOver, setTokenWaitOver] = useState(false)
  const waitingForToken = !user && isInitialized && hasPendingAuthToken
  useEffect(() => {
    if (!waitingForToken) return
    const timer = window.setTimeout(() => setTokenWaitOver(true), PENDING_TOKEN_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [waitingForToken])

  if (user) return <>{children}</>

  if (!isInitialized || (hasPendingAuthToken && !tokenWaitOver)) {
    return <LoadingScreen message={loadingMessage} />
  }

  if (hasPendingAuthToken && typeof window !== 'undefined') {
    // 使えないトークンを残すと、ログイン後に戻ってきたときも同じ待ちになる
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`)
  }
  return <Navigate to={buildAuthUrl('login', `${location.pathname}${location.search}`)} replace />
}
