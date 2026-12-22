/**
 * 新しい版を検知したら、お知らせを出さずに自動で切り替える。
 *
 * このアプリは画面用の Service Worker を使っていない（プッシュ通知用の /sw.js だけ）。
 * 新しい版の検知は lazyWithRetry の initVersionCheck（index.html のハッシュ比較）で行い、
 * ここでは「いつ再読み込みしてよいか」だけを決める。
 *
 * - 次の画面遷移（pushState / replaceState / 戻る・進む）のとき、遷移先の URL をそのまま読み込み直す
 *   （クエリだけが変わる遷移も含む。replaceState は履歴を増やさない読み込みにする）
 * - タブが非表示から表示に戻ったとき、または検知した時点で、途中の入力が無ければ読み込み直す
 * - 途中の入力があるページ（予約・確認・貸切申込・プロフィール登録・グループ／チャット等）、
 *   値の入った入力欄、開いているダイアログがあるときは、その場では読み込み直さず次の遷移まで待つ
 * - スタッフ用の画面（管理画面 ADMIN_PATHS・シナリオマスタ・開発用ページ）は、
 *   タブ復帰・操作なしでは読み込み直さず、画面遷移のときだけ切り替える
 *   （スケジュール表を見ながら電話対応している最中に画面が変わらないように）
 */
import { ADMIN_PATHS, parsePath } from '@/pages/adminDashboardRouting'
import { claimAutoReloadFor } from '@/lib/autoReloadGuard'

/** その場では再読み込みしないページ（次の遷移まで待つ） */
const IN_PROGRESS_PATH_PATTERNS: RegExp[] = [
  /\/scenario(-detail)?\//, // 公演選択・予約確認（同じ URL のまま確認画面に切り替わる）
  /\/private-booking-(request|select)/,
  /\/complete-profile/,
  /\/signup/,
  /\/login/,
  /\/(reset|set)-password/,
  /\/group\//,
  /\/coupon-claim/,
  /\/mypage/,
  // 組織登録（旧 /register から移る）。確認ステップでは入力欄が消えるので、登録完了まで常に途中扱い（#1027）
  /(^|\/)(start|register)(\/|$)/,
]

/** 最後の操作からこの時間が経つまでは、即時の再読み込みをしない（押した直後に消えないように） */
const IDLE_MS = 10 * 1000

const TEXT_INPUT_TYPES = new Set(['', 'text', 'email', 'tel', 'number', 'url', 'password', 'search', 'date', 'time', 'datetime-local'])

/** スタッフ用の画面か（画面遷移のときだけ切り替える） */
export function isStaffPath(pathname: string): boolean {
  const { page, organizationSlug } = parsePath(pathname)
  // /stores（組織なし）はお客様向けの店舗一覧
  if (page === 'stores' && !organizationSlug) return false
  return ADMIN_PATHS.includes(page) || page === 'scenarios-edit' || page.startsWith('scenario-master') || page.startsWith('dev-')
}

export function isInProgressPath(pathname: string): boolean {
  return IN_PROGRESS_PATH_PATTERNS.some((pattern) => pattern.test(pathname))
}

/** 値の入った入力欄・開いているダイアログがあるか */
export function hasUnsavedInput(root: ParentNode = document): boolean {
  if (root.querySelector('[role="dialog"], [role="alertdialog"]')) return true
  const fields = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
  for (const field of fields) {
    if (field.readOnly || field.disabled) continue
    if (field instanceof HTMLInputElement && (field.type === 'checkbox' || field.type === 'radio')) {
      // 最初の状態から変えたチェックは未保存の変更として守る（シフト提出など。#1027）
      if (field.checked !== field.defaultChecked) return true
      continue
    }
    if (field instanceof HTMLInputElement && !TEXT_INPUT_TYPES.has(field.type)) continue
    if (field.value.trim() !== '') return true
  }
  for (const select of root.querySelectorAll<HTMLSelectElement>('select')) {
    if (select.disabled) continue
    const options = [...select.options]
    if (select.multiple) {
      if (options.some(option => option.selected !== option.defaultSelected)) return true
      continue
    }
    // 単一選択は、既定の選択（無ければ先頭）から変わっていれば未保存とみなす
    const defaultIndex = options.findIndex(option => option.defaultSelected)
    if (options.length > 0 && select.selectedIndex !== (defaultIndex >= 0 ? defaultIndex : 0)) return true
  }
  return Boolean(root.querySelector('[contenteditable="true"]:not(:empty)'))
}

const defaultLoader = {
  // iOS Safari の bfcache などから古い HTML が戻らないよう、更新ボタン（forceReloadLatest）と同じく
  // _v 付きの URL で読み込み直す（#1027）。ただし同じ版へ 1 回だけの記録は消さない（消すと古い版で起動し続けたとき繰り返す）
  reload: () => {
    try {
      const url = new URL(window.location.href)
      url.searchParams.set('_v', String(Date.now()))
      window.location.replace(url.toString())
    } catch {
      window.location.reload()
    }
  },
  assign: (url: string) => window.location.assign(url),
  replace: (url: string) => window.location.replace(url),
}
let loader = defaultLoader

let pending = false
/** 切り替え先の版。読み込み直す直前に記録し、同じ版へは 1 回だけ自動で切り替える */
let pendingHash: string | null = null
let installed = false
let lastInteractionAt = 0

export function isUpdatePending(): boolean {
  return pending
}

function canReloadInPlace(): boolean {
  if (isStaffPath(window.location.pathname)) return false
  if (isInProgressPath(window.location.pathname)) return false
  if (hasUnsavedInput()) return false
  return Date.now() - lastInteractionAt >= IDLE_MS
}

/** 予約を取り消し、自動で読み込み直してよいか返す（同じ版へ既に切り替えた・記録できないときは false） */
function claimPending(): boolean {
  const hash = pendingHash
  pending = false
  pendingHash = null
  return hash !== null && claimAutoReloadFor(hash)
}

function reloadNow(): void {
  if (claimPending()) loader.reload()
}

function tryReloadInPlace(): void {
  if (!pending || document.visibilityState !== 'visible') return
  if (canReloadInPlace()) reloadNow()
}

/** 遷移先を新しい版で読み込むなら、その URL を返す */
function reloadTargetOf(data: unknown, url: string | URL | null | undefined, options: { querySwitch: boolean }): string | null {
  // location.state を使って画面間で値を渡す遷移は、読み込み直すと値が消えるので通常どおり進める
  const userState = (data as { usr?: unknown } | null)?.usr
  if (!pending || url == null || (userState !== undefined && userState !== null)) return null
  const next = new URL(String(url), window.location.href)
  if (next.origin !== window.location.origin) return null
  if (next.pathname === window.location.pathname) {
    // パスが同じでもクエリが変わる遷移（売上管理のタブなど）は別の画面として切り替える（#1027）。
    // ただしシートを開くなど同じ画面の中の切り替えで書きかけを消さないよう、入力が無いときだけ
    if (!options.querySwitch || next.search === window.location.search || hasUnsavedInput()) return null
  }
  return claimPending() ? next.toString() : null
}

/** react-router が呼ぶ history.pushState / replaceState を包み、遷移のタイミングで新しい版を読み込む */
function patchHistory(): void {
  const originalPush = window.history.pushState.bind(window.history)
  window.history.pushState = function (data: unknown, unused: string, url?: string | URL | null) {
    const target = reloadTargetOf(data, url, { querySwitch: true })
    if (target) {
      loader.assign(target)
      return
    }
    originalPush(data, unused, url)
  }
  // navigate(..., { replace: true }) や <Navigate replace>（ログイン後の移動など）も新しい版で開く。履歴は増やさない
  const originalReplace = window.history.replaceState.bind(window.history)
  window.history.replaceState = function (data: unknown, unused: string, url?: string | URL | null) {
    const target = reloadTargetOf(data, url, { querySwitch: false })
    if (target) {
      loader.replace(target)
      return
    }
    originalReplace(data, unused, url)
  }

  window.addEventListener('popstate', () => {
    if (pending) reloadNow()
  })
}

/** 新しい版の検知時に、切り替え先の版を渡して呼ぶ */
export function markUpdateAvailable(latestHash: string): void {
  pending = true
  pendingHash = latestHash
  tryReloadInPlace()
}

/** 起動時に 1 回だけ呼ぶ */
export function installSilentAppUpdate(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  patchHistory()

  const markInteraction = () => {
    lastInteractionAt = Date.now()
  }
  window.addEventListener('pointerdown', markInteraction, { capture: true, passive: true })
  window.addEventListener('keydown', markInteraction, { capture: true, passive: true })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      // 戻ってきた直後は操作中ではないので、待ち時間を無視して判定する
      lastInteractionAt = 0
      tryReloadInPlace()
    }
  })

  // 何も触らずに開いているだけのページでも、操作が止まれば切り替える
  window.setInterval(tryReloadInPlace, IDLE_MS)
}

/** テスト用 */
export function __resetSilentAppUpdateForTest(testLoader?: Partial<typeof defaultLoader>): void {
  pending = false
  pendingHash = null
  lastInteractionAt = 0
  loader = { ...defaultLoader, ...testLoader }
}
