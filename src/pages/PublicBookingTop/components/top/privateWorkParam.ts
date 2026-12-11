/** 組織トップ「貸切で遊ぶ」で選んだ作品を入れるアドレスの項目（?work=作品）。戻る・共有で同じ作品が開く（えいきち 2026-12-09） */
export const PRIVATE_WORK_PARAM = 'work'

/** 組織トップの貸切のタブで、その作品の空きを開くアドレス */
export function privateWorkPath(orgSlug: string, work: string): string {
  return `/${orgSlug}?${PRIVATE_WORK_PARAM}=${encodeURIComponent(work)}`
}
