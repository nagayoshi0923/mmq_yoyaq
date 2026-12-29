export type SettingsScope = 'organization' | 'store' | 'scenario' | 'performance'

export const SETTINGS_SCOPES: { id: SettingsScope; label: string; description: string }[] = [
  { id: 'organization', label: '組織共通', description: '自社全体の運用ルールと予約サイト' },
  { id: 'store', label: '店舗別', description: '店舗を選んで営業時間・予約・案内を設定' },
  { id: 'scenario', label: '作品別', description: '共通の作品情報と、自社の料金・開催条件' },
  { id: 'performance', label: '公演別', description: '開催日時ごとの担当・募集・個別案内' },
]

export interface SettingsPageDefinition {
  id: string
  label: string
  scope: 'organization' | 'store'
  description: string
  effect: string
  related?: string[]
}

export const SETTINGS_PAGES: SettingsPageDefinition[] = [
  { id: 'organization-info', label: '組織情報', scope: 'organization', description: '組織名・連絡先・予約サイトの紹介文', effect: '自社の組織情報を変更します。他の組織の情報には反映しません。' },
  { id: 'organization-design', label: '予約サイトのデザイン', scope: 'organization', description: 'テーマ色・ヘッダー画像・アイコン', effect: '自社の予約サイトの表示に反映します。' },
  { id: 'faq', label: 'FAQ', scope: 'organization', description: '予約サイトに掲載する質問と回答', effect: '自社FAQを編集します。共通FAQの編集は権限のある管理者が行います。' },
  { id: 'blog', label: 'ブログ・お知らせ', scope: 'organization', description: '記事の内容・公開状態', effect: '公開した記事が自社の予約サイトに表示されます。' },
  { id: 'booking-notice', label: '予約時の注意事項', scope: 'organization', description: '対象店舗・予約種別を指定する案内', effect: '組織で管理し、各案内で指定した店舗・予約種別に表示します。', related: ['cancellation'] },
  { id: 'categories', label: 'カテゴリ・作者表記', scope: 'organization', description: '自社で使う作品の分類と作者表記', effect: '自社の作品分類・作者表記を管理します。共通の作品マスタとは別です。' },
  { id: 'recruitment', label: '開催判断・追加募集', scope: 'organization', description: '作品が参照する共通の人数・割合基準', effect: '「組織共通」を選んだ作品に反映します。個別指定の作品と、案内済みの条件・期限は保持します。' },
  { id: 'organization-time-slots', label: '公演の時間帯', scope: 'organization', description: '平日・休日の朝・昼・夜の標準時刻', effect: '公演作成時の標準の時間枠です。作成済み公演の日時を一括変更する操作ではありません。', related: ['performance-schedule'] },
  { id: 'shift', label: 'シフト提出', scope: 'organization', description: '提出期間・対象月・編集期限', effect: '自社スタッフのシフト提出に使用します。' },
  { id: 'salary', label: '報酬の共通基準', scope: 'organization', description: 'GM・GMテスト・受付の報酬と適用日', effect: '公演日に対応する履歴を使用します。作品別のGM報酬もあるため、個別設定と合わせて確認してください。' },
  { id: 'notifications', label: '通知・共通メッセージ', scope: 'organization', description: '通知の有効化・貸切チャットの案内・送信テスト', effect: '自社全体の通知と共通案内を変更します。店舗ごとの予約通知は別に設定します。', related: ['store-notifications', 'email'] },
  { id: 'cancellation-billing', label: 'キャンセル料の請求', scope: 'organization', description: '振込先・請求・照合の設定', effect: 'キャンセル料請求の設定です。予約時の規定は組織共通を基本に、店舗・シナリオ・公演で個別指定できます。', related: ['cancellation'] },
  { id: 'email-logs', label: 'メール送信履歴', scope: 'organization', description: '送信結果を確認', effect: '履歴の確認画面です。メール本文の変更や再送はこの分類の変更では発生しません。', related: ['email'] },
  { id: 'system', label: 'システムの表示名', scope: 'organization', description: '自社で使用するシステム名', effect: '自社の設定です。MMQ全体の管理設定ではありません。' },
  { id: 'business-hours', label: '営業時間', scope: 'store', description: '曜日別の営業時間・休業日', effect: '選択した店舗に保存します。「全店舗に適用」は各店舗への一括保存です。共通設定の継承ではありません。' },
  { id: 'performance-schedule', label: '標準の公演時間', scope: 'store', description: '作品未選択時の標準所要時間', effect: '選択した店舗の公演を新規作成するときに使います。作成済み公演の日時は変更しません。', related: ['organization-time-slots'] },
  { id: 'booking-cutoff', label: '通常予約の受付締切', scope: 'organization', description: '開催決定後の予約受付締切', effect: '組織共通の値をシナリオ・公演ごとに上書きできます。', related: ['private-booking', 'recruitment'] },
  { id: 'private-booking', label: '貸切予約の受付締切', scope: 'organization', description: 'シナリオ共通の受付締切と個別指定', effect: '共通設定を使うシナリオに適用します。シナリオ編集で個別に上書きできます。' },
  { id: 'private-group-photos', label: '貸切グループの写真', scope: 'organization', description: 'グループのチャットに送れる写真の枚数', effect: 'グループ全体で送れる写真の上限です。MMQ の既定は 10 枚で、組織共通で変えられます。送った写真は期限なく残り、上限を下げても消えません。' },
  { id: 'operations-common', label: '開催判断・準備・片付け・クーポン・事前配役アンケート', scope: 'organization', description: '組織共通の判断時刻・準備時間・片付け時間・クーポン利用・アンケート設定', effect: '店舗・シナリオ・公演で個別指定できます。店舗の設定に値が入っている項目は、店舗の値が優先されます。', related: ['store-operations'] },
  { id: 'store-operations', label: '開催判断・準備・片付け・クーポン・事前配役アンケート', scope: 'store', description: '店舗での個別指定', effect: '組織共通を継承し、シナリオ・公演の指定があれば優先します。', related: ['operations-common'] },
  { id: 'payment-common', label: '支払い方法の案内', scope: 'organization', description: '予約時に表示する組織共通の案内', effect: '店舗・シナリオ・公演で個別指定した項目以外に適用します。店舗の設定に値が入っている項目は、店舗の値が優先されます。', related: ['reservation'] },
  { id: 'reservation', label: '支払い方法の案内', scope: 'store', description: '予約時に表示する支払い方法', effect: '組織共通の案内を使うか、この店舗で個別指定します。シナリオ・公演の指定があれば優先します。', related: ['private-booking', 'cancellation', 'email'] },
  { id: 'cancellation-common', label: 'キャンセル・予約変更', scope: 'organization', description: '組織共通の規定・期限・料率', effect: '個別指定のない店舗・シナリオ・公演に適用します。予約済みの条件は維持します。店舗の設定に値が入っている項目は、店舗の値が優先されます。', related: ['cancellation', 'cancellation-billing'] },
  { id: 'cancellation', label: 'キャンセル・変更', scope: 'store', description: '通常・貸切の規定、期限、料金・返金案内', effect: '組織共通の規定を使うか、この店舗で個別指定します。シナリオ・公演の指定を優先し、予約済みの条件は維持します。', related: ['cancellation-billing', 'booking-notice'] },
  { id: 'email-common', label: 'メール・リマインド', scope: 'organization', description: '共通のメール文面と送信日程', effect: '個別指定のない店舗・シナリオ・公演に適用します。店舗の設定に値が入っている項目は、店舗の値が優先されます。', related: ['email'] },
  { id: 'email', label: 'メール・リマインド', scope: 'store', description: '差出人情報・文面・リマインド日程', effect: '予約確定・貸切確定の文面は、公演 → シナリオ → 店舗 → 組織共通 → 標準文面の順です。送信済みメールは変更しません。', related: ['notifications', 'email-logs'] },
  { id: 'store-notifications', label: '店舗の予約通知', scope: 'store', description: '新規予約・キャンセルの通知とWebhook', effect: '選択した店舗の通知設定です。組織全体の通知スイッチは組織共通で設定します。', related: ['notifications'] },
  { id: 'data', label: 'データ出力', scope: 'store', description: '出力形式の保存とデータの書き出し', effect: '出力形式は選択した店舗に保存します。書き出すデータの範囲は各出力処理の説明を確認してください。' },
]

export function getSettingsPage(tab: string) {
  return SETTINGS_PAGES.find(page => page.id === tab)
}

export function settingsPath(slug: string, tab = 'overview', storeId?: string) {
  const query = new URLSearchParams({ tab })
  if (storeId) query.set('store', storeId)
  return `/${encodeURIComponent(slug)}/settings?${query}`
}

export function resolveSettingsStore(stores: { id: string }[], requested: string | null, allowAll: boolean) {
  if (requested === 'all' && allowAll) return 'all'
  if (requested && requested !== 'all') return stores.some(store => store.id === requested) ? requested : ''
  return stores[0]?.id ?? ''
}
