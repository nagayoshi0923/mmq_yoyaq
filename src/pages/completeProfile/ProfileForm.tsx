/**
 * 登録の最後の入力（Figma「プロトタイプ（スマホ全画面）」74:954 プロフィール）。
 * 見本はお名前と電話番号だけだが、今の必須項目（都道府県・生年月日・パスワード）はそのまま残す。
 */
import type { Dispatch, SetStateAction, FormEvent, ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react'
import { MMQ_RED } from '@/components/renewal/fonts'
import { Link } from 'react-router-dom'
import { signOutAndGoHome } from './signOutAndGoHome'
import { countRemainingRequired } from './profileRemaining'

// 都道府県リスト
const PREFECTURES = [
  '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県',
  '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
  '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県',
  '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県',
  '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県',
  '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県',
  '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'
]

/** 例の文字は入力済みに見えないよう薄く（点検 10） */
const PLACEHOLDER_CLASS = 'placeholder:opacity-50'

interface ProfileFormProps {
  userEmail: string
  handleSubmit: (e: FormEvent) => void
  name: string
  setName: Dispatch<SetStateAction<string>>
  nickname: string
  setNickname: Dispatch<SetStateAction<string>>
  phone: string
  setPhone: Dispatch<SetStateAction<string>>
  prefecture: string
  setPrefecture: Dispatch<SetStateAction<string>>
  birthDate: string
  setBirthDate: Dispatch<SetStateAction<string>>
  isOAuthUser: boolean
  showPassword: boolean
  setShowPassword: Dispatch<SetStateAction<boolean>>
  password: string
  setPassword: Dispatch<SetStateAction<string>>
  confirmPassword: string
  setConfirmPassword: Dispatch<SetStateAction<string>>
  acceptTerms: boolean
  setAcceptTerms: Dispatch<SetStateAction<boolean>>
  acceptNewsletter: boolean
  setAcceptNewsletter: Dispatch<SetStateAction<boolean>>
  error: string
  isLoading: boolean
}

export function ProfileForm({
  userEmail, handleSubmit, name, setName, nickname, setNickname, phone, setPhone,
  prefecture, setPrefecture, birthDate, setBirthDate, isOAuthUser, showPassword, setShowPassword,
  password, setPassword, confirmPassword, setConfirmPassword, acceptTerms, setAcceptTerms,
  acceptNewsletter, setAcceptNewsletter, error, isLoading,
}: ProfileFormProps) {
  const { remaining, total } = countRemainingRequired({
    name, phone, prefecture, birthDate, isOAuthUser, password, confirmPassword, acceptTerms,
  })
  const inputClass = `h-[50px] rounded-none border-gray-300 bg-white text-base ${PLACEHOLDER_CLASS}`
  return (
    <div className="min-h-screen bg-[#f4f4f2]">
      <header className="flex h-12 items-center border-b border-gray-200 bg-white px-4">
        <Link to="/" className="text-xl font-black tracking-wider" style={{ color: MMQ_RED }}>MMQ</Link>
      </header>
      <div className="flex h-12 items-center border-b border-gray-200 bg-white px-4">
        <h1 className="text-lg font-bold">プロフィール</h1>
      </div>

      <main className="mx-auto max-w-lg space-y-3 px-3 py-3">
        <section className="border border-gray-200 bg-white px-4 py-5">
          <p className="text-sm leading-relaxed">
            はじめに、予約に使う情報を入れてください。あとでマイページから変えられます。
          </p>
          {userEmail && (
            <p className="mt-1 text-sm text-muted-foreground">メール: {userEmail}</p>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <Field id="name" label="お名前" required>
              <Input id="name" type="text" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" placeholder="例：山田 花子" className={inputClass} disabled={isLoading} />
            </Field>

            <Field id="nickname" label="ニックネーム" note="公演中や貸切グループで呼ばれる名前です">
              <Input id="nickname" type="text" value={nickname} onChange={(e) => setNickname(e.target.value)} autoComplete="nickname" placeholder="例：はなこ" className={inputClass} disabled={isLoading} />
            </Field>

            <Field id="phone" label="電話番号" required note="当日の連絡に使います。ほかのお客様には見えません">
              <Input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required autoComplete="tel" placeholder="090-0000-0000" className={inputClass} disabled={isLoading} />
            </Field>

            <Field id="prefecture" label="お住まいの都道府県" required>
              <select
                id="prefecture"
                value={prefecture}
                onChange={(e) => setPrefecture(e.target.value)}
                required
                className="h-[50px] w-full border border-gray-300 bg-white px-3 text-base text-foreground disabled:opacity-50"
                disabled={isLoading}
              >
                <option value="">選んでください</option>
                {PREFECTURES.map((pref) => (
                  <option key={pref} value={pref}>{pref}</option>
                ))}
              </select>
            </Field>

            <Field id="birthDate" label="生年月日" required>
              <Input
                id="birthDate"
                type="text"
                inputMode="numeric"
                value={birthDate}
                onChange={(e) => {
                  // 数字とスラッシュのみ許可し、YYYY/MM/DD に自動で区切る
                  let value = e.target.value.replace(/[^\d/]/g, '')
                  const digits = value.replace(/\//g, '')
                  if (digits.length <= 4) value = digits
                  else if (digits.length <= 6) value = `${digits.slice(0, 4)}/${digits.slice(4)}`
                  else value = `${digits.slice(0, 4)}/${digits.slice(4, 6)}/${digits.slice(6, 8)}`
                  setBirthDate(value)
                }}
                placeholder="例：1990/01/15"
                maxLength={10}
                className={inputClass}
               
                disabled={isLoading}
              />
            </Field>

            {/* パスワード（メールで登録した方のみ） */}
            {!isOAuthUser && (
              <>
                <Field id="password" label="パスワード" required note="6文字以上">
                  <div className="relative">
                    <Input id="password" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} autoComplete="new-password" placeholder="6文字以上" className={`${inputClass} pr-10`} disabled={isLoading} />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                      aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </Field>
                <Field id="confirmPassword" label="パスワード（確認）" required>
                  <Input id="confirmPassword" type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={6} autoComplete="new-password" placeholder="もう一度入力" className={inputClass} disabled={isLoading} />
                  {confirmPassword && password === confirmPassword && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-green-700">
                      <CheckCircle2 className="h-3 w-3" />
                      パスワードが一致しています
                    </p>
                  )}
                </Field>
              </>
            )}

            {/* 利用規約同意（必須） */}
            <label htmlFor="terms" className="flex min-h-[64px] cursor-pointer items-center gap-3 border border-gray-200 px-3 py-3 text-sm">
              <input
                id="terms"
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="h-6 w-6 shrink-0 accent-[#111]"
                disabled={isLoading}
              />
              <span>
                <Link to="/terms" className="underline underline-offset-4" target="_blank">利用規約</Link>
                と
                <Link to="/privacy" className="underline underline-offset-4" target="_blank">プライバシーポリシー</Link>
                に同意します
              </span>
            </label>

            {/* お知らせメール */}
            <label htmlFor="newsletter" className="flex cursor-pointer items-center gap-3 px-3 text-sm">
              <input
                id="newsletter"
                type="checkbox"
                checked={acceptNewsletter}
                onChange={(e) => setAcceptNewsletter(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-[#111]"
                disabled={isLoading}
              />
              新作やキャンペーンのお知らせメールを受け取る
            </label>

            {error && (
              <div className="flex items-start gap-2 border border-red-300 bg-red-50 p-3">
                <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-500" />
                <p className="text-sm text-red-700">{error}</p>
              </div>
            )}

            {/* 残りの必須項目（点検 10） */}
            <p className="text-center text-sm text-muted-foreground" aria-live="polite" data-testid="profile-remaining">
              {remaining > 0
                ? `必須 ${total} 項目のうち、あと ${remaining} 項目です`
                : '必須項目はすべて入力しました'}
            </p>

            <button
              type="submit"
              className="flex h-[54px] w-full items-center justify-center text-base font-bold text-white disabled:opacity-50"
              style={{ backgroundColor: MMQ_RED }}
              disabled={isLoading}
            >
              {isLoading ? '登録中...' : '登録してはじめる'}
            </button>
          </form>
        </section>

        <section className="border border-gray-200 bg-white px-4 py-5 text-sm leading-loose">
          <p>登録すると</p>
          <p>・公演の予約と貸切の申込</p>
          <p>・遊んだ作品の記録</p>
          <p>・クーポン</p>
          <p>が使えます</p>
        </section>

        <div className="pt-1 text-center">
          <button
            type="button"
            onClick={() => {
              // scope:'local' でローカルセッションだけクリア。終わらない場合も上限時間で打ち切って移動する
              void signOutAndGoHome()
            }}
            className="text-xs text-muted-foreground underline"
          >
            ログアウトしてトップページに戻る
          </button>
        </div>
      </main>
    </div>
  )
}

function Field({ id, label, required, note, children }: { id: string; label: string; required?: boolean; note?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 flex items-center gap-2 text-base font-bold">
        {label}
        {required && <span className="text-xs font-normal" style={{ color: MMQ_RED }}>必須</span>}
      </label>
      {children}
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}
