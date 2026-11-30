/**
 * ログイン/新規登録/パスワード再設定（Figma「プロトタイプ（スマホ全画面）」74:907・74:935）
 * 1つの部品で mode を切り替える。灰色の地に白い箱、Google → またはメールで → 黒いボタン。
 */
import React, { useState, useEffect } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import type { User } from '@supabase/supabase-js'
import { usePageMeta } from '@/hooks/usePageMeta'
import { getOrganizationSlugFromPath } from '@/lib/publicBookingPath'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import { loginProfileReadApi } from '@/lib/api/organizationReadApi'
import { logger } from '@/utils/logger'
import { resendSignupConfirmationEmail } from '@/lib/authResendSignup'
import { PageBar } from '@/components/renewal/PageBar'
import { MMQ_RED } from '@/components/renewal/fonts'
import { Link, useLocation } from 'react-router-dom'
import {
  buildSignupEmailRedirectTo,
  forgetReturnUrl,
  normalizeReturnTo,
  readAuthIntent,
  readReturnToFromSearch,
  readOAuthCallbackReturnTo,
  rememberReturnUrl,
  RETURN_URL_STORAGE_KEY,
} from '@/lib/authReturn'
import { Eye, EyeOff, AlertCircle, CheckCircle, Loader2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { reportAuthFailure } from '@/contexts/auth/authDiagnostics'
import { LOGIN_PROFILE_TIMEOUT, resolveLoginDestination, withLoginProfileTimeout } from './loginDestination'
import { setLoginCompletionPending } from './loginCompletion'

/** ログイン処理が無応答のまま打ち切られたことを示すエラーメッセージ */
const LOGIN_WATCHDOG_TIMEOUT = 'LOGIN_WATCHDOG_TIMEOUT'
/** ログイン処理の応答を待つ上限（ミリ秒） */
const LOGIN_WATCHDOG_TIMEOUT_MS = 15000

// ソーシャルログインアイコン
function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
    </svg>
  )
}

function DiscordIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="#5865F2">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/>
    </svg>
  )
}

function TwitterIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
    </svg>
  )
}

interface LoginFormProps {
  signup?: boolean
}

type AuthMode = 'login' | 'signup' | 'forgot'

export function LoginForm({ signup = false }: LoginFormProps = {}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [mode, setMode] = useState<AuthMode>(signup ? 'signup' : 'login')
  usePageMeta({
    title: mode === 'signup' ? '新規登録 | MMQ' : mode === 'forgot' ? 'パスワード再設定 | MMQ' : 'ログイン | MMQ',
    noindex: true,
  })
  const [message, setMessage] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isResendingConfirmation, setIsResendingConfirmation] = useState(false)
  const [showResendOption, setShowResendOption] = useState(false)
  /** Google OAuth など: signInWithOAuth のデフォルト遷移が内部ロックで固まる事例への対策中に表示 */
  const [isOAuthRedirecting, setIsOAuthRedirecting] = useState(false)
  const oauthHangTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const { signIn, loading, reloadUser } = useAuth()
  /**
   * ログインのあとの利用者情報の読み取り（2026-10-26 本番ログイン障害: 応答が止まると「ログイン成功！リダイレクト中...」のまま進まなかった）。
   * 期限つきで、失敗・期限切れはセッションを残したまま理由と「利用者情報を再読み込み」を出す（パスワードのログインはやり直さない）。
   * 古い試行の遅れた結果・画面を離れたあとの結果では遷移しない
   */
  const [resolvingProfile, setResolvingProfile] = useState(false)
  const [profileRetryUser, setProfileRetryUser] = useState<User | null>(null)
  const profileAttemptRef = React.useRef(0)
  const submitInFlightRef = React.useRef(false)
  const resolvingProfileRef = React.useRef(false)
  const mountedRef = React.useRef(true)
  React.useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false } }, [])
  // ログインを完了させている途中は /login の自動移動を止める（loginCompletion.ts）。画面を離れたら解除
  const completingLogin = (mode === 'login' && isSubmitting) || resolvingProfile || !!profileRetryUser
  React.useEffect(() => { setLoginCompletionPending(completingLogin) }, [completingLogin])
  React.useEffect(() => () => setLoginCompletionPending(false), [])
  const finishLogin = async (signedInUser: User) => {
    if (resolvingProfileRef.current) return
    const attempt = ++profileAttemptRef.current
    let navigated = false
    resolvingProfileRef.current = true
    setResolvingProfile(true)
    setProfileRetryUser(null)
    setError('')
    setMessage('ログイン成功！リダイレクト中...')
    try {
      // 行き先（役割・所属・組織の URL）と、アプリ全体の利用者情報（役割）の両方が確定してから遷移する
      const [destination, appUser] = await withLoginProfileTimeout(Promise.all([
        resolveLoginDestination(signedInUser.id, {
          returnUrl: sessionStorage.getItem('returnUrl'),
          pathSlug: getOrganizationSlugFromPath(),
        }),
        reloadUser(signedInUser),
      ]))
      if (!appUser) throw new Error('LOGIN_APP_USER_UNRESOLVED')
      if (!mountedRef.current || attempt !== profileAttemptRef.current) return
      if (destination.clearReturnUrl) sessionStorage.removeItem('returnUrl')
      // 移動が描画されるまで「ログイン完了の途中」を保つ（先に解くと /login の自動移動が /dashboard などへ先回りする）。
      // 画面を離れたときに解除される
      navigated = true
      navigate(destination.path, { replace: true })
    } catch (err) {
      if (!mountedRef.current || attempt !== profileAttemptRef.current) return
      logger.error('Login profile read failed:', err)
      setMessage('')
      setProfileRetryUser(signedInUser)
      setError(err instanceof Error && err.message === LOGIN_PROFILE_TIMEOUT
        ? 'ログインは完了しています。利用者情報の読み込みが応答しませんでした。「利用者情報を再読み込み」を押してください。'
        : 'ログインは完了しています。利用者情報を読み込めませんでした。「利用者情報を再読み込み」を押してください。')
    } finally {
      if (!navigated && attempt === profileAttemptRef.current) resolvingProfileRef.current = false
      if (!navigated && mountedRef.current && attempt === profileAttemptRef.current) setResolvingProfile(false)
    }
  }
  const navigate = useNavigate()
  const location = useLocation()
  /** ログイン・登録の後に戻る画面（URL の ?redirect=。確認メールのリンクにも載せる） */
  const [returnTo, setReturnTo] = useState<string | null>(() => readReturnToFromSearch(location.search))
  const authIntent = readAuthIntent(returnTo)

  React.useEffect(() => {
    return () => {
      if (oauthHangTimeoutRef.current) {
        clearTimeout(oauthHangTimeoutRef.current)
        oauthHangTimeoutRef.current = null
      }
    }
  }, [])
  
  // フィールド別のインラインエラー
  const [emailError, setEmailError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  
  // メールアドレスのリアルタイムバリデーション
  const validateEmail = (value: string) => {
    if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setEmailError('有効なメールアドレスを入力してください')
    } else {
      setEmailError('')
    }
  }
  
  // パスワードのリアルタイムバリデーション（ログイン時のみ）
  const validatePassword = (value: string) => {
    if (value && value.length < 6) {
      setPasswordError('6文字以上で入力してください')
    } else {
      setPasswordError('')
    }
  }

  // URLパラメータから初期モードと戻り先URLを設定
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search)
    if (urlParams.get('signup') === 'true' || signup) {
      setMode('signup')
    }
    
    // 戻り先は URL（?redirect=）が正。Google ログイン用にタブ内にも写す。
    // 戻り先なしで開いたときは古い値を消す（前に押した別ページへ飛ぶのを防ぐ。点検 3）。
    // 例外: クーポン受け取りのようにトークンを URL に出さない画面は state で「残す」と伝える
    const fromUrl = readReturnToFromSearch(window.location.search)
    const callbackReturnTo = readOAuthCallbackReturnTo()
    const keepStored = Boolean(callbackReturnTo) || (location.state as { keepReturnUrl?: boolean } | null)?.keepReturnUrl === true
    if (fromUrl) {
      rememberReturnUrl(fromUrl)
      setReturnTo(fromUrl)
    } else if (keepStored) {
      setReturnTo(callbackReturnTo ?? normalizeReturnTo(sessionStorage.getItem(RETURN_URL_STORAGE_KEY)))
    } else {
      forgetReturnUrl()
      setReturnTo(null)
    }
    
    // sessionStorageからエラーメッセージを取得（OAuthログイン失敗時など）
    const authError = sessionStorage.getItem('auth_error')
    if (authError) {
      setError(authError)
      sessionStorage.removeItem('auth_error')
    }
  }, [signup, location.state])

  // モード切替時にフォームをリセット
  const switchMode = (newMode: AuthMode) => {
    setMode(newMode)
    setError('')
    setMessage('')
    setPassword('')
    setEmailError('')
    setPasswordError('')
    setShowResendOption(false)
  }

  // 確認メール再送信
  const handleResendConfirmation = async () => {
    if (!email.trim()) {
      setError('メールアドレスを入力してください')
      return
    }
    setIsResendingConfirmation(true)
    setError('')
    setMessage('')
    try {
      const redirectTo = buildSignupEmailRedirectTo(window.location.origin, returnTo)
      const result = await resendSignupConfirmationEmail(email.trim(), redirectTo)
      if (result.ok) {
        setMessage('確認メールを再送信しました。メールのリンクから登録を完了してください。届かない場合は迷惑メールフォルダもご確認ください。')
        setShowResendOption(false)
      } else {
        setError(result.message || '確認メールの再送信に失敗しました。しばらくしてから再度お試しください。')
      }
    } catch (err) {
      logger.error('Resend confirmation error:', err)
      setError('確認メールの再送信に失敗しました。しばらくしてから再度お試しください。')
    } finally {
      setIsResendingConfirmation(false)
    }
  }

  // ソーシャルログイン
  // skipBrowserRedirect で OAuth URL だけ取得し、こちらで location.assign する。
  // デフォルト（SDK が即リダイレクト）だと GoTrue 内部ロックや環境次第で await が終わらず UI が固まることがある。
  const handleSocialLogin = async (provider: 'google' | 'discord' | 'twitter') => {
    if (oauthHangTimeoutRef.current) {
      clearTimeout(oauthHangTimeoutRef.current)
      oauthHangTimeoutRef.current = null
    }
    try {
      setError('')
      setIsOAuthRedirecting(true)

      oauthHangTimeoutRef.current = setTimeout(() => {
        oauthHangTimeoutRef.current = null
        setIsOAuthRedirecting(false)
        setError(
          '認証サーバーへの接続がタイムアウトしました。ネットワークや広告ブロッカーを確認し、再度お試しください。'
        )
      }, 20000)

      sessionStorage.setItem('oauth_mode', mode)
      // 新規登録はプロフィール登録画面へ直接戻し、登録後に戻り先へ（next に載せる）。
      // このときタブ内の戻り先は消す（ログイン直後に登録画面から戻り先へ引きはがされるのを防ぐ）
      let oauthRedirectTo: string
      if (mode === 'signup') {
        forgetReturnUrl()
        oauthRedirectTo = buildSignupEmailRedirectTo(window.location.origin, returnTo)
      } else {
        rememberReturnUrl(returnTo)
        oauthRedirectTo = `${window.location.origin}${returnTo ?? '/'}`
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: oauthRedirectTo,
          // ログインはアカウント選択を毎回出さず、再利用セッションで速くする（新規登録のみ明示選択）
          queryParams:
            provider === 'google' && mode === 'signup'
              ? { prompt: 'select_account' }
              : undefined,
          skipBrowserRedirect: true,
        },
      })

      if (oauthHangTimeoutRef.current) {
        clearTimeout(oauthHangTimeoutRef.current)
        oauthHangTimeoutRef.current = null
      }

      if (error) {
        setIsOAuthRedirecting(false)
        throw error
      }

      const url = data?.url
      if (url && typeof url === 'string') {
        window.location.assign(url)
        return
      }

      // 一部のキー／SDK組み合わせで url が返らない場合がある → 従来のブラウザリダイレクトにフォールバック
      logger.warn('OAuth: URL が返らなかったため skipBrowserRedirect なしで再試行します')
      const { error: fallbackError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: oauthRedirectTo,
          queryParams:
            provider === 'google' && mode === 'signup'
              ? { prompt: 'select_account' }
              : undefined,
        },
      })
      if (fallbackError) {
        setIsOAuthRedirecting(false)
        throw fallbackError
      }
      // 成功時はページが Google 等へ遷移する
    } catch (error: unknown) {
      setIsOAuthRedirecting(false)
      const message = error instanceof Error ? error.message : 'ソーシャルログインに失敗しました'
      setError(message)
      logger.error('Social login error:', error)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    // 送信は 1 回ずつ（同じ瞬間の二度押しも描画を待たずに止める）。利用者情報の読み取り中も受け付けない
    if (submitInFlightRef.current || resolvingProfileRef.current) return
    // ログイン済みで利用者情報だけ読めなかった状態では、パスワードのログイン（冒頭のログアウトを含む）をやり直さず、
    // 利用者情報の再読み込みだけを行う（セッションを壊さない。2026-10-26 本番ログイン障害）
    if (mode === 'login' && profileRetryUser) {
      void finishLogin(profileRetryUser)
      return
    }
    submitInFlightRef.current = true
    setIsSubmitting(true)
    
    try {
      setError('')
      setMessage('')
      
      if (mode === 'forgot') {
        // パスワードリセット
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        })
        if (error) throw error
        setMessage('パスワードリセット用のメールを送信しました。メールをご確認ください。')
        
      } else if (mode === 'signup') {
        // 以前「Googleでログイン」を試したときの oauth_mode=login が残っていると、
        // メール確認リンク後の SIGNED_IN で顧客未登録扱いされサインアウトされる（AuthContext 側も修正済み）
        sessionStorage.removeItem('oauth_mode')

        // 既存メールアドレスチェック：登録状態を詳細に確認
        // RLS を回避するため SECURITY DEFINER の RPC を使用（anon からでも呼び出し可能）
        const { data: registrationStatus, error: checkError } = await loginProfileReadApi.checkEmailRegistrationStatus(email)

        if (checkError) {
          logger.error('Email check error:', checkError)
          // RPC が失敗した場合でも登録フローを止めない（フォールバック）
        } else if (registrationStatus === 'confirmed') {
          // 登録済み・確認済み → ログインを促す
          setMode('login')
          setPassword('')
          setError('このメールアドレスは既に登録されています。ログインしてください。')
          return
        } else if (registrationStatus === 'pending_confirmation') {
          // 登録済み・未確認 → 確認メールを再送信
          const redirectTo = buildSignupEmailRedirectTo(window.location.origin, returnTo)
          const resent = await resendSignupConfirmationEmail(email, redirectTo)
          if (resent.ok) {
            setMessage(
              '確認メールを再送信しました。メールのリンクから登録を完了してください。届かない場合は迷惑メールフォルダもご確認ください。'
            )
            setError('')
            return
          }
          // 再送信失敗時はエラーメッセージを表示して再送信オプションを提供
          setMode('login')
          setPassword('')
          setShowResendOption(true)
          setError(resent.message || '確認メールの再送信に失敗しました。しばらくしてから再度お試しください。')
          logger.warn('確認メール再送失敗:', resent.message)
          return
        }

        // 新規登録（Magic Link 方式）
        // signInWithOtp を使用：PKCE の code_verifier 問題を回避
        // Supabase Auth のメール送信は SMTP 次第で数十秒かかることがある
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: {
            shouldCreateUser: true,
            // 戻り先（選んでいた公演・招待ページ）をメールのリンクに載せる。別のタブで開いても消えない（点検 1）
            emailRedirectTo: buildSignupEmailRedirectTo(window.location.origin, returnTo),
          }
        })
        
        if (error) {
          logger.error('signInWithOtp error:', error)
          throw error
        }
        
        logger.debug('Magic Link sent to:', email)
        setMessage('確認メールを送信しました。メールのリンクをクリックして登録を完了してください。')
        
      } else {
        // ログイン（signIn は getUser を挟まずセッション確定まで返す）
        // supabase-js の auth 呼び出しが navigator.locks 待ちで永遠に resolve しない事故が
        // あるため、15秒で打ち切って必ずエラー表示に落とす（スピナー固着の防止）
        let watchdogTimer: ReturnType<typeof setTimeout> | undefined
        const watchdog = new Promise<never>((_, reject) => {
          watchdogTimer = setTimeout(
            () => reject(new Error(LOGIN_WATCHDOG_TIMEOUT)),
            LOGIN_WATCHDOG_TIMEOUT_MS
          )
        })
        let signedUser: Awaited<ReturnType<typeof signIn>>['user']
        try {
          const result = await Promise.race([signIn(email, password), watchdog])
          signedUser = result.user
        } finally {
          if (watchdogTimer !== undefined) clearTimeout(watchdogTimer)
        }

        // 認証は成功。利用者情報（役割・所属）を読んで行き先を決めるのは別の段階（期限つき・失敗したら再読み込み）。
        // ログインの応答を待つ間に画面を離れていたら、読み取り・遷移を始めない
        if (!mountedRef.current) return
        await new Promise((resolve) => setTimeout(resolve, 0))
        if (!mountedRef.current) return
        await finishLogin(signedUser)
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : ''
      
      if (mode === 'forgot') {
        // パスワードリセットは成功・失敗を区別しない（セキュリティ上）
        setMessage('パスワードリセット用のメールを送信しました。登録済みのアドレスの場合、メールが届きます。')
      } else if (mode === 'signup') {
        // 新規登録エラーを適切に表示
        if (errorMessage.includes('already registered') || errorMessage.includes('already exists') || errorMessage.includes('既に登録')) {
          // 既に登録済みの場合は再送信オプションを表示
          setMode('login')
          setPassword('')
          setShowResendOption(true)
          setError('このメールアドレスは既に登録されています。ログインするか、確認メールを再送信してください。')
        } else if (errorMessage.includes('Invalid email')) {
          setError('有効なメールアドレスを入力してください')
        } else if (errorMessage.includes('Password')) {
          setError('パスワードは6文字以上で入力してください')
        } else if (errorMessage.includes('security purposes') || errorMessage.includes('after') && errorMessage.includes('seconds')) {
          // レート制限エラー
          const match = errorMessage.match(/after (\d+) seconds/)
          const seconds = match ? match[1] : '30'
          setError(`セキュリティのため、${seconds}秒後に再度お試しください`)
        } else {
          setError('アカウント作成に失敗しました: ' + (errorMessage || 'もう一度お試しください'))
        }
      } else {
        // ログインエラー
        if (errorMessage === LOGIN_WATCHDOG_TIMEOUT) {
          reportAuthFailure('signIn', error, { watchdog: true })
          setError('ログイン処理が応答しませんでした。ページを再読み込みしてから、もう一度お試しください。改善しない場合は他のMMQのタブを閉じてください。')
        } else if (errorMessage.includes('Invalid login credentials')) {
          setError('メールアドレスまたはパスワードが正しくありません')
        } else if (errorMessage.includes('Email not confirmed')) {
          setShowResendOption(true)
          setError('メールアドレスが確認されていません。確認メールを再送信してください。')
        } else if (errorMessage.includes('too many requests')) {
          setError('ログイン試行回数が多すぎます。しばらく待ってから再度お試しください')
        } else {
          setError('ログインに失敗しました。もう一度お試しください')
        }
      }
      logger.error('Auth error:', error)
    } finally {
      submitInFlightRef.current = false
      setIsSubmitting(false)
    }
  }

  const isLoading = loading || isSubmitting || isOAuthRedirecting || resolvingProfile
  const pageTitle = mode === 'forgot' ? 'パスワードの再設定' : mode === 'signup' ? '新規登録' : 'ログイン'
  const inputClass = 'h-[50px] rounded-none border-gray-300 bg-white text-base'
  const goBack = () => {
    if (mode === 'forgot') { switchMode('login'); return }
    if (window.history.length > 1) navigate(-1)
    else navigate('/')
  }

  return (
    <div className="min-h-screen bg-[#f4f4f2]" data-testid={`auth-page-${mode}`}>
      {/* 見出しの帯（MMQ のロゴ） */}
      <header className="flex h-12 items-center justify-between border-b border-gray-200 bg-white px-4">
        <Link to="/" className="text-xl font-black tracking-wider" style={{ color: MMQ_RED }}>MMQ</Link>
        <Link to="/" className="text-sm">トップへ</Link>
      </header>
      <PageBar title={pageTitle} onBack={goBack} />

      <main className="mx-auto max-w-lg space-y-3 px-3 py-3">
        <h1 className="sr-only">{pageTitle}</h1>
        <section className="border border-gray-200 bg-white px-4 py-5">
          {/* 何を予約しようとしているか・この後の流れ（点検 25） */}
          {mode !== 'forgot' && (returnTo || mode === 'signup') && (
            <div className="mb-4 space-y-2" data-testid="auth-context">
              {returnTo && (
                <div className="bg-[#f4f4f2] px-4 py-3 text-sm">
                  {authIntent ? (
                    <p>
                      <span className="block text-muted-foreground">ご予約の途中です</span>
                      <span className="font-bold">{authIntent.label}</span>
                    </p>
                  ) : null}
                  <p className={authIntent ? 'mt-1 text-muted-foreground' : 'text-muted-foreground'}>
                    {mode === 'signup'
                      ? '登録が終わると、元の画面に戻ります。'
                      : 'ログインすると、元の画面に戻ります。'}
                  </p>
                </div>
              )}
              {mode === 'signup' && (
                <p className="text-sm text-muted-foreground">
                  この後の流れ: メールが届く → メールのリンクを開く → お名前など 8 項目を入力
                </p>
              )}
            </div>
          )}

          {mode === 'forgot' && (
            <p className="mb-3 text-sm leading-relaxed">登録したメールアドレスに、パスワードを決め直すためのリンクを送ります。</p>
          )}

          {/* Google（Discord / X は一時的に無効） */}
          {mode !== 'forgot' && (
            <>
              {isOAuthRedirecting && (
                <p className="mb-2 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  Google の画面へ移動しています…
                </p>
              )}
              <button
                type="button"
                onClick={() => handleSocialLogin('google')}
                disabled={isLoading}
                className="flex h-[54px] w-full items-center justify-center gap-3 border border-gray-300 bg-white text-base font-bold transition-colors hover:bg-gray-50 disabled:opacity-50"
                data-testid="auth-google"
              >
                <GoogleIcon className="h-5 w-5" />
                Googleで{mode === 'signup' ? '登録' : '続ける'}
              </button>
              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-gray-200" />
                <span className="text-xs text-muted-foreground">またはメールで</span>
                <div className="h-px flex-1 bg-gray-200" />
              </div>
            </>
          )}

          {/* メッセージ表示（エラーはボタン直前に表示するのでここでは除外） */}
          {message && (
            <div className="mb-4 flex items-start gap-3 border border-green-200 bg-green-50 p-4">
              <CheckCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-green-600" />
              <p className="text-sm text-green-800">{message}</p>
            </div>
          )}

          {mode === 'signup' && isSubmitting && !message && (
            <div className="mb-4 flex items-start gap-3 bg-[#f4f4f2] p-3">
              <Loader2 className="mt-0.5 h-5 w-5 flex-shrink-0 animate-spin text-muted-foreground" />
              <div className="text-sm">
                <p>登録確認と確認メールの送信中です。</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  メールサーバの混雑時は 1 分ほどかかることがあります。この画面を閉じないでください。
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-base font-bold">メールアドレス</label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  validateEmail(e.target.value)
                }}
                onBlur={(e) => validateEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="mail@example.com"
                className={`${inputClass} ${emailError ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`}
               
              />
              {emailError && (
                <p className="mt-1 flex items-center gap-1 text-xs text-red-600">
                  <AlertCircle className="h-3 w-3" />
                  {emailError}
                </p>
              )}
            </div>

            {mode === 'login' && (
              <div>
                <label htmlFor="password" className="mb-1.5 block text-base font-bold">パスワード</label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      validatePassword(e.target.value)
                    }}
                    onBlur={(e) => validatePassword(e.target.value)}
                    required
                    minLength={6}
                    autoComplete="current-password"
                    placeholder="パスワード"
                    className={`${inputClass} pr-10 ${passwordError ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`}
                   
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                    aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
                {passwordError && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-red-600">
                    <AlertCircle className="h-3 w-3" />
                    {passwordError}
                  </p>
                )}
              </div>
            )}

            {/* エラー表示（ボタン直前に表示して見逃し防止） */}
            {error && (
              <div className="border border-red-300 bg-red-50 p-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 flex-shrink-0 text-red-500" />
                  <p className="text-sm text-red-700">{error}</p>
                </div>
                {profileRetryUser && !resolvingProfile && (
                  <button
                    type="button"
                    data-testid="login-profile-retry"
                    onClick={() => { void finishLogin(profileRetryUser) }}
                    className="mt-2 text-sm font-medium text-red-700 underline"
                  >
                    利用者情報を再読み込み
                  </button>
                )}
                {showResendOption && (
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={isResendingConfirmation}
                    className="mt-2 flex w-full items-center justify-center gap-1 text-sm underline"
                  >
                    {isResendingConfirmation ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" />
                        再送信中...
                      </>
                    ) : (
                      '確認メールを再送信する'
                    )}
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              className="flex h-[52px] w-full items-center justify-center bg-[#111] text-base font-bold text-white disabled:opacity-50"
              disabled={isLoading}
            >
              {isLoading
                ? <Loader2 className="h-5 w-5 animate-spin" />
                : mode === 'forgot' ? 'リンクを送る' : mode === 'signup' ? '登録メールを送る' : 'ログイン'}
            </button>

            {mode === 'login' && (
              <div className="text-center">
                <button type="button" onClick={() => switchMode('forgot')} className="text-sm underline underline-offset-4" data-testid="auth-forgot">
                  パスワードを忘れた方
                </button>
              </div>
            )}
          </form>

          {mode === 'forgot' && (
            <p className="mt-4 bg-[#f4f4f2] px-4 py-3 text-sm leading-relaxed">
              メールが届かないときは、迷惑メールフォルダを確かめてください。Googleで登録した方はパスワードはありません。
            </p>
          )}

          {mode === 'signup' && (
            <p className="mt-4 text-sm text-muted-foreground">
              <Link to="/terms" className="underline underline-offset-4">利用規約</Link>
              と
              <Link to="/privacy" className="underline underline-offset-4">プライバシーポリシー</Link>
              への同意は、最後の入力画面でお願いします。
            </p>
          )}
        </section>

        {mode === 'login' && (
          <section className="border border-gray-200 bg-white px-4 py-5">
            <h2 className="text-lg font-bold">はじめての方</h2>
            <p className="mt-2 text-sm leading-relaxed">予約や貸切の申込には、無料の会員登録が必要です。Googleならそのまま登録できます。</p>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className="mt-3 flex h-[50px] w-full items-center justify-center border bg-white text-base font-bold"
              style={{ borderColor: MMQ_RED, color: MMQ_RED }}
              data-testid="auth-to-signup"
            >
              新規登録
            </button>
          </section>
        )}

        {mode === 'signup' && (
          <section className="border border-gray-200 bg-white px-4 py-5">
            <h2 className="text-lg font-bold">会員の方</h2>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="mt-3 flex h-[50px] w-full items-center justify-center border border-gray-300 bg-white text-base"
              data-testid="auth-to-login"
            >
              ログイン
            </button>
          </section>
        )}

        {mode === 'forgot' && (
          <section className="border border-gray-200 bg-white px-4 py-4">
            <button type="button" onClick={() => switchMode('login')} className="text-sm underline underline-offset-4">ログインに戻る ›</button>
          </section>
        )}

        <nav className="flex items-center justify-center gap-5 pt-2 text-xs text-muted-foreground" aria-label="規約など">
          <Link to="/terms">利用規約</Link>
          <Link to="/privacy">プライバシー</Link>
          <Link to="/security">セキュリティ</Link>
          <Link to="/contact">お問い合わせ</Link>
        </nav>
      </main>
    </div>
  )
}
