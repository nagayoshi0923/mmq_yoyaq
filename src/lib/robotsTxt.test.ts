import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Google の robots.txt の判定（一致する中で一番長い行が勝ち、同じ長さなら Allow）を再現する。
 * 公開ページの画面づくりに使う API を塞ぐと、Googlebot には中身の無いページに見えて
 * 作品ページがまとめて「重複」扱いになる（2026-12 の Search Console 262 件）。
 */
function isAllowed(robots: string, url: string): boolean {
  let best: { len: number; allow: boolean } | null = null
  for (const raw of robots.split('\n')) {
    const line = raw.replace(/#.*/, '').trim()
    const m = line.match(/^(Allow|Disallow):\s*(\S*)$/i)
    if (!m || !m[2]) continue
    const pattern = m[2]
    const re = new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'))
    if (!re.test(url)) continue
    const allow = m[1].toLowerCase() === 'allow'
    if (!best || pattern.length > best.len || (pattern.length === best.len && allow)) {
      best = { len: pattern.length, allow }
    }
  }
  return best ? best.allow : true
}

const robots = readFileSync(resolve(__dirname, '../../public/robots.txt'), 'utf8')

describe('robots.txt', () => {
  it('公開ページの画面づくりに使う読み取りAPIは Googlebot が読める', () => {
    expect(isAllowed(robots, '/api/scenarios?slug=senjin-regasutoria&org_id=a0000000-0000-0000-0000-000000000001')).toBe(true)
    expect(isAllowed(robots, '/api/cancellation-billing?action=public-policy&organization=queens-waltz')).toBe(true)
  })

  it('それ以外の API と管理・会員ページは塞いだまま', () => {
    expect(isAllowed(robots, '/api/reservations')).toBe(false)
    expect(isAllowed(robots, '/api/cancellation-billing?action=charge')).toBe(false)
    expect(isAllowed(robots, '/api/customers')).toBe(false)
    expect(isAllowed(robots, '/mypage')).toBe(false)
    expect(isAllowed(robots, '/queens-waltz/schedule')).toBe(false)
  })

  it('団体の管理画面は、そのまま・下の階層・? 付きのどれでも塞ぐ', () => {
    const names = [...robots.matchAll(/^Disallow: \/\*\/([a-z-]+)\$$/gm)].map(m => m[1])
    expect(names.length).toBeGreaterThan(10)
    for (const name of names) {
      expect(isAllowed(robots, `/queens-waltz/${name}`), name).toBe(false)
      expect(isAllowed(robots, `/queens-waltz/${name}/edit/1`), name).toBe(false)
      expect(isAllowed(robots, `/queens-waltz/${name}?month=2027-01`), name).toBe(false)
    }
  })

  it('画面の部品（/assets/ の JS・CSS）は、管理画面と同じ名前で始まっても読める', () => {
    // 2026-12: 「Disallow: /*/manual」が /assets/manualPlayHistoryLimit-xxx.js に当たり、
    // Googlebot には全ページが「新しいバージョンがあります」の画面に見えていた
    const names = [...robots.matchAll(/^Disallow: \/\*\/([a-z-]+)\$$/gm)].map(m => m[1])
    for (const name of names) {
      expect(isAllowed(robots, `/assets/${name}-AbC123.js`), name).toBe(true)
      expect(isAllowed(robots, `/assets/${name}PlayHistoryLimit-AbC123.js`), name).toBe(true)
      expect(isAllowed(robots, `/assets/${name}Utils-AbC123.css`), name).toBe(true)
    }
    expect(isAllowed(robots, '/assets/manualPlayHistoryLimit-CxkxTwcb.js')).toBe(true)
    expect(isAllowed(robots, '/assets/scheduleUtils-BPMAFfj8.js')).toBe(true)
    expect(isAllowed(robots, '/assets/scheduleUiApi-D3ndGuzL.js')).toBe(true)
  })

  it('ビルド済みの部品があれば、どれも塞いでいない', () => {
    const dir = resolve(__dirname, '../../dist/assets')
    if (!existsSync(dir)) return
    const blocked = readdirSync(dir).filter(file => !isAllowed(robots, `/assets/${file}`))
    expect(blocked).toEqual([])
  })

  it('公開ページは読める', () => {
    expect(isAllowed(robots, '/queens-waltz/scenario/senjin-regasutoria')).toBe(true)
    expect(isAllowed(robots, '/scenario/senjin-regasutoria')).toBe(true)
    expect(isAllowed(robots, '/queens-waltz')).toBe(true)
  })
})
