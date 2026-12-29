/** 検索用に揃える（全角半角・大文字小文字・空白・カタカナとひらがなの違いを気にしない） */
export function normalizeSearchText(v: string): string {
  return v.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
}
