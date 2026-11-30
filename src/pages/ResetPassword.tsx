import { useState, useEffect, type ReactNode } from 'react'
import { MMQ_RED } from '@/components/renewal/fonts'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import { CheckCircle2, AlertCircle } from 'lucide-react'
import { logger } from '@/utils/logger'
import { getErrorMessage } from '@/lib/errorFields'
import { ensureRecoverySession } from './resetPassword/recoverySession'

// パスワードリセット中フラグ（AuthContextがロールを更新しないようにするため）
// sessionStorageを使用（XSS対策としてグローバル変数より安全）
const PASSWORD_RESET_FLAG_KEY = 'MMQ_PASSWORD_RESET_IN_PROGRESS'

export function ResetPassword() {
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [tokens, setTokens] = useState<{ accessToken: string | null; refreshToken: string | null }>({
    accessToken: null,
    refreshToken: null,
  })
  const [isCheckingSession, setIsCheckingSession] = useState(true)
  const [countdown, setCountdown] = useState(5)
  const [isRedirecting, setIsRedirecting] = useState(false)

  useEffect(() => {
    // URLのハッシュフラグメントまたはクエリパラメータからトークンを取得
    const setupTokens = async () => {
      try {
        // ヘルパー関数: URLパラメータの取得
        const extractParam = (key: string): string | null => {
          // ハッシュから検索
          const hashParams = new URLSearchParams(window.location.hash.substring(1))
          let value = hashParams.get(key)
          
          if (value) return value

          // クエリパラメータから検索
          const searchParams = new URLSearchParams(window.location.search)
          value = searchParams.get(key)
          
          if (value) return value

          // URL全体から正規表現でパラメータを抽出する (最後の手段)
          const pattern = new RegExp(`${key}=([^&?#]*)`, 'i')
          const match = window.location.href.match(pattern)
          if (match && match[1]) {
            try {
              return decodeURIComponent(match[1])
            } catch {
              return match[1]
            }
          }
          return null
        }

        const accessToken = extractParam('access_token')
        const refreshToken = extractParam('refresh_token')
        const type = extractParam('type')
        // 使用済み・期限切れのリンクは、認証サーバーが error_code を付けて戻す（例: otp_expired）
        const linkErrorCode = extractParam('error_code')
        if (linkErrorCode && !accessToken) {
          logger.warn('リセットリンクのエラー:', linkErrorCode)
          setError('リセットリンクの有効期限が切れているか、すでに使われています。もう一度パスワードリセットを申請してください。')
          setIsCheckingSession(false)
          return
        }

        logger.log('🔧 ResetPassword: URL解析 v3', {
          hasAccessToken: !!accessToken,
          hasRefreshToken: !!refreshToken,
          type,
          url: window.location.href
        })

        // typeがrecoveryであることを確認（パスワードリセット用のリンク）
        if (type && type !== 'recovery') {
          logger.warn('予期しないリンクタイプ:', type)
          setError('このリンクはパスワードリセット用ではありません。')
          setIsCheckingSession(false)
          return
        }

        if (accessToken && refreshToken) {
          // トークンが見つかった場合、stateに保存
          // 既存セッションがあっても、リカバリートークンがあるならそれを優先するために保存する
          setTokens({ accessToken, refreshToken })
          setIsCheckingSession(false)
        } else if (type === 'recovery') {
          // typeがrecoveryだがトークンがない場合（Safari/iOS でハッシュが消えることがある）
          // URLからの再取得を試みる
          logger.warn('Recovery typeだがトークンがない - 既存セッションを確認')
          const { data: { session: existingSession } } = await supabase.auth.getSession()
          
          if (existingSession) {
            logger.log('既存のセッションが見つかりました（recoveryモード）')
            setTokens({ accessToken: null, refreshToken: null })
            setIsCheckingSession(false)
          } else {
            setError('リセットリンクの処理に失敗しました。もう一度メールのリンクをクリックするか、再申請してください。')
            setIsCheckingSession(false)
          }
        } else {
          // トークンがない場合、既存のセッションを確認
          const { data: { session: existingSession } } = await supabase.auth.getSession()
          
          if (existingSession) {
            logger.log('既存のセッションが見つかりました（トークンなし）')
            setTokens({ accessToken: null, refreshToken: null })
          } else {
            // セッションもトークンもない場合
            setError('無効なリセットリンクです。もう一度パスワードリセットを申請してください。')
          }
          setIsCheckingSession(false)
        }
      } catch (err) {
        logger.error('Setup error:', err)
        setError('エラーが発生しました。もう一度お試しください。')
        setIsCheckingSession(false)
      }
    }

    setupTokens()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    
    if (newPassword.length < 6) {
      setError('パスワードは6文字以上である必要があります')
      return
    }
    
    if (newPassword !== confirmPassword) {
      setError('パスワードが一致しません')
      return
    }
    
    setIsLoading(true)
    
    // パスワードリセット中フラグを設定（AuthContextがロールを更新しないように）
    sessionStorage.setItem(PASSWORD_RESET_FLAG_KEY, 'true')
    
    try {
      // 1. リンクで作られたログインを使う（ログアウトはしない。src/pages/resetPassword/recoverySession.ts）
      const sessionResult = await ensureRecoverySession(supabase.auth, tokens)
      if (!sessionResult.ok) throw new Error(sessionResult.message)
      
      logger.log('🔑 パスワード更新リクエスト送信...')
      const { data: updateData, error } = await supabase.auth.updateUser({
        password: newPassword
      })
      
      if (error) {
        logger.error('Update user error:', error)
        // 「新しいパスワードが古いパスワードと同じ」エラーの場合、より分かりやすいメッセージを表示
        if (error.message.includes('should be different from the old password')) {
          throw new Error('新しいパスワードは現在のパスワードと異なるものを設定してください')
        }
        throw error
      }

      logger.log('✅ パスワード更新成功:', updateData)
      setSuccess(true)
      // フラグをクリア（成功後はsignOutするので問題ない）
      sessionStorage.removeItem(PASSWORD_RESET_FLAG_KEY)
    } catch (error) {
      setError('パスワードの更新に失敗しました: ' + (getErrorMessage(error) || ''))
      logger.error('Password reset error:', error)
      // エラー時もフラグをクリア
      sessionStorage.removeItem(PASSWORD_RESET_FLAG_KEY)
    } finally {
      setIsLoading(false)
    }
  }

  // 成功後のカウントダウン
  useEffect(() => {
    if (!success || isRedirecting) return

    if (countdown > 0) {
      const timer = setTimeout(() => {
        setCountdown(countdown - 1)
      }, 1000)
      return () => clearTimeout(timer)
    } else if (countdown === 0 && !isRedirecting) {
      // countdown が 0 になったらリダイレクト処理を開始
      setIsRedirecting(true)
    }
  }, [success, countdown, isRedirecting])

  // リダイレクト処理を別のuseEffectで実行
  useEffect(() => {
    if (isRedirecting) {
      supabase.auth.signOut().then(() => {
        // /login へリダイレクト
        window.location.href = window.location.origin + '/login'
      })
    }
  }, [isRedirecting])

  const handleGoToLogin = () => {
    if (isRedirecting) return // 既にリダイレクト中なら何もしない
    setIsRedirecting(true)
  }

  const shell = (children: ReactNode) => (
    <div className="min-h-screen bg-[#f4f4f2]">
      <header className="flex h-12 items-center border-b border-gray-200 bg-white px-4">
        <a href="/" className="text-xl font-black tracking-wider" style={{ color: MMQ_RED }}>MMQ</a>
      </header>
      <div className="flex h-12 items-center border-b border-gray-200 bg-white px-4">
        <h1 className="text-lg font-bold">新しいパスワード</h1>
      </div>
      <main className="mx-auto max-w-lg space-y-3 px-3 py-3">{children}</main>
    </div>
  )

  if (success) {
    return shell(
      <section className="space-y-4 border border-gray-200 bg-white px-4 py-5">
        <p className="flex items-center gap-2 text-lg font-bold"><CheckCircle2 className="h-6 w-6 text-green-600" aria-hidden="true" />パスワードを変えました</p>
        <p className="text-sm leading-relaxed">新しいパスワードでログインできます。{countdown}秒後にログインの画面へ移ります。</p>
        <button
          type="button"
          onClick={handleGoToLogin}
          className="flex h-[52px] w-full items-center justify-center bg-[#111] text-base font-bold text-white disabled:opacity-50"
          disabled={isRedirecting}
        >
          {isRedirecting ? 'ログインの画面へ移動中...' : '今すぐログインする'}
        </button>
      </section>,
    )
  }

  return shell(
    <>
      <section className="border border-gray-200 bg-white px-4 py-5">
        <p className="mb-3 text-sm leading-relaxed">新しいパスワードを決めてください。</p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="newPassword" className="mb-1.5 block text-base font-bold">新しいパスワード</label>
            <Input
              id="newPassword"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={6}
              placeholder="6文字以上"
              disabled={isLoading}
              className="h-[50px] rounded-none border-gray-300 bg-white text-base"
             
              autoComplete="new-password"
            />
          </div>
          <div>
            <label htmlFor="confirmPassword" className="mb-1.5 block text-base font-bold">もう一度入力</label>
            <Input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={6}
              placeholder="確認のため、もう一度"
              disabled={isLoading}
              className="h-[50px] rounded-none border-gray-300 bg-white text-base"
             
              autoComplete="new-password"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 border border-red-300 bg-red-50 p-3">
              <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-500" />
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          <button
            type="submit"
            className="flex h-[52px] w-full items-center justify-center bg-[#111] text-base font-bold text-white disabled:opacity-50"
            disabled={isLoading || isCheckingSession}
          >
            {isLoading ? 'パスワードを変更中...' : isCheckingSession ? '準備中...' : 'パスワードを変える'}
          </button>
        </form>
      </section>
      <section className="border border-gray-200 bg-white px-4 py-4">
        <a href="/login" className="text-sm underline underline-offset-4">ログインに戻る ›</a>
      </section>
    </>,
  )
}
