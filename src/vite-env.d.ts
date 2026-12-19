/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  readonly VITE_APP_ENV: string
  readonly VITE_SKIP_STAFF_LOOKUP: string
  readonly VITE_DISABLE_SW?: string
  /** ウェブプッシュ（VAPID）の公開鍵。無ければ通知の案内を出さない（貸切グループ 段階 3） */
  readonly VITE_VAPID_PUBLIC_KEY?: string
  /** 特定商取引法に基づく表記に出す電話番号。公開リポジトリに置かず Vercel の環境変数で渡す。無ければ「請求があれば開示」を出す */
  readonly VITE_LEGAL_CONTACT_PHONE?: string
  readonly DEV: boolean
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
