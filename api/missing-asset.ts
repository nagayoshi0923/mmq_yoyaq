import type { VercelRequest, VercelResponse } from '@vercel/node'

/**
 * /assets/ に無いファイルへの要求を受ける（vercel.json の rewrites。実在するファイルは先に静的配信される）。
 *
 * /assets/ の静的ファイルには 1 年の immutable を付けている。無いファイルの 404 にも同じ指定が付くと、
 * 公開の切り替わりの瞬間に 404 になった画面の部品をブラウザが 1 年覚えてしまい、
 * 「画面を読み込めませんでした」から再読み込みでも抜け出せなくなる。404 は保存させない。
 */
export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('CDN-Cache-Control', 'no-store')
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
  res.status(404).setHeader('Content-Type', 'text/plain; charset=utf-8').send('Not Found')
}
