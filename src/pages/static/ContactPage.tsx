/**
 * お問い合わせページ
 * @path /contact
 */
import { useState, useEffect } from 'react'
import { StaticBox, StaticPageShell } from '@/components/renewal/StaticPageShell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Send, Clock, CheckCircle, AlertCircle, Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { logger } from '@/utils/logger'
import { useAuth } from '@/contexts/AuthContext'
import { useCustomerData } from '@/pages/BookingConfirmation/hooks/useCustomerData'

const INQUIRY_TYPES = [
  { value: 'reservation', label: '予約について' },
  { value: 'cancel', label: 'キャンセルについて' },
  { value: 'account', label: 'アカウントについて' },
  { value: 'store', label: '店舗について' },
  { value: 'bug', label: '不具合の報告' },
  { value: 'suggestion', label: 'ご意見・ご要望' },
  { value: 'partnership', label: 'MMQ への参加（店舗の方）' },
  { value: 'other', label: 'その他' },
]

export function ContactPage() {
  const { user } = useAuth()
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    // トップの「店舗の方へ」から ?type=partnership で来たら種別を選んだ状態にする
    type: (() => {
      const t = new URLSearchParams(window.location.search).get('type')
      return t && INQUIRY_TYPES.some((it) => it.value === t) ? t : ''
    })(),
    subject: '',
    message: '',
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSubmitted, setIsSubmitted] = useState(false)

  // ログイン中のユーザー情報を自動入力
  useEffect(() => {
    if (user) {
      setFormData(prev => ({
        ...prev,
        // お客様の user.name はメールの @ より前なので、お名前は下で登録済みの情報から入れる
        name: prev.name || (user.role === 'customer' ? '' : user.name || ''),
        email: prev.email || user.email || '',
      }))
    }
  }, [user])

  // お客様は登録済みのお名前を入れる（入力済みなら上書きしない）
  const { customerName: registeredName } = useCustomerData({ userId: user?.role === 'customer' ? user.id : undefined, userEmail: user?.role === 'customer' ? user.email : undefined })
  useEffect(() => {
    if (registeredName) setFormData(prev => (prev.name ? prev : { ...prev, name: registeredName }))
  }, [registeredName])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!formData.name || !formData.email || !formData.type || !formData.message) {
      toast.error('必須項目を入力してください')
      return
    }

    setIsSubmitting(true)
    
    try {
      // お問い合わせ専用のEdge Functionを呼び出し（認証不要）
      const { data, error } = await supabase.functions.invoke('send-contact-inquiry', {
        body: {
          name: formData.name,
          email: formData.email,
          type: formData.type,
          subject: formData.subject,
          message: formData.message,
        }
      })

      if (error || (data && !data.success)) {
        logger.error('お問い合わせ送信エラー:', error || data?.error)
        throw new Error(data?.error || '送信に失敗しました')
      }

      setIsSubmitted(true)
      toast.success('お問い合わせを送信しました')
    } catch (error) {
      logger.error('お問い合わせ処理エラー:', error)
      toast.error('送信に失敗しました。時間をおいて再度お試しください。')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isSubmitted) {
    return (
      <StaticPageShell title="お問い合わせ">
        <StaticBox testId="contact-done">
          <div className="text-center">
            <CheckCircle className="mx-auto mb-3 h-10 w-10 text-green-600" aria-hidden="true" />
            <h2 className="mb-3 text-lg font-bold">お問い合わせを受け付けました</h2>
            <p className="mb-6 text-sm leading-relaxed text-gray-700">
              ご連絡いただきありがとうございます。<br />
              内容を確認の上、2〜3営業日以内にメールにてご返信いたします。
            </p>
            <Link to="/" className="flex h-[52px] w-full items-center justify-center bg-[#111] text-base font-bold text-white">
              トップページへ戻る
            </Link>
          </div>
        </StaticBox>
      </StaticPageShell>
    )
  }

  return (
    <StaticPageShell title="お問い合わせ">
        {/* 注意事項 */}
        <div className="border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-600 mt-0.5" />
            <div>
              <h3 className="font-semibold text-amber-900 mb-1">ご返信について</h3>
              <p className="text-sm text-amber-800">
                お問い合わせへの返信は、2〜3営業日以内にメールにてお送りいたします。<br />
                土日祝日は対応しておりませんので、あらかじめご了承ください。
              </p>
            </div>
          </div>
        </div>

        {/* フォーム */}
        <StaticBox title="お問い合わせ内容">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                お名前 <span className="text-red-500">*</span>
              </label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="山田 太郎"
                className="h-12 rounded-none bg-white"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                メールアドレス <span className="text-red-500">*</span>
              </label>
              <Input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="example@email.com"
                className="h-12 rounded-none bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              お問い合わせ種別 <span className="text-red-500">*</span>
            </label>
            <Select
              value={formData.type}
              onValueChange={(value) => setFormData({ ...formData, type: value })}
            >
              <SelectTrigger className="h-12 rounded-none bg-white">
                <SelectValue placeholder="選択してください" />
              </SelectTrigger>
              <SelectContent>
                {INQUIRY_TYPES.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              件名
            </label>
            <Input
              value={formData.subject}
              onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
              placeholder="お問い合わせの件名"
              className="h-12 rounded-none bg-white"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              お問い合わせ内容 <span className="text-red-500">*</span>
            </label>
            <Textarea
              value={formData.message}
              onChange={(e) => setFormData({ ...formData, message: e.target.value })}
              placeholder="お問い合わせ内容をご記入ください"
              rows={8}
              className={
                formData.message.length > 0 && formData.message.length < 10
                  ? 'rounded-none bg-white border-red-500 focus-visible:ring-red-500'
                  : 'rounded-none bg-white'
              }
            />
            <div className="flex items-center justify-between mt-1">
              <p className={`text-xs ${
                formData.message.length > 0 && formData.message.length < 10
                  ? 'text-red-500 font-medium'
                  : 'text-gray-500'
              }`}>
                {formData.message.length > 0 && formData.message.length < 10 ? (
                  <span className="inline-flex items-center gap-1"><AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />あと{10 - formData.message.length}文字必要です</span>
                ) : (
                  '10文字以上で入力してください'
                )}
              </p>
              <p className={`text-xs ${
                formData.message.length >= 10
                  ? 'text-green-600 font-medium'
                  : formData.message.length > 0
                  ? 'text-red-500'
                  : 'text-gray-500'
              }`}>
                {formData.message.length >= 10 && <Check className="mr-0.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}
                {formData.message.length}文字
              </p>
            </div>
          </div>

          <div className="pt-4">
            <Button
              type="submit"
              size="lg"
              className="h-[52px] w-full rounded-none bg-[#111] text-base font-bold text-white hover:bg-[#111]/90"
              disabled={isSubmitting || !formData.name || !formData.email || !formData.type || formData.message.length < 10}
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  送信中...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <Send className="w-5 h-5" />
                  送信する
                </span>
              )}
            </Button>
          </div>
        </form>
        </StaticBox>

        {/* FAQ誘導 */}
        <StaticBox>
          <p className="text-center text-sm text-muted-foreground">
            よくある質問は<Link to="/faq" className="mx-0.5 underline underline-offset-4">FAQ</Link>をご確認ください
          </p>
        </StaticBox>
    </StaticPageShell>
  )
}

