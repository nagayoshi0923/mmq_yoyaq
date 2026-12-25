import type { VercelRequest, VercelResponse } from '@vercel/node'
import { hasPublicStore } from './_lib/seoShell.js'
import { db, getMissingEnvError } from './_lib/db.js'
import { listPublicOrganizations, listPublicStores } from './_lib/publicListings.js'
import { areaPath, storePagePath } from '../src/lib/storeArea.js'

const SITE_ORIGIN = 'https://mmq.game'

const STATIC_PATHS = [
  '/',
  '/guide',
  '/guide/private',
  '/private-booking/select-organization',
  '/faq',
  '/stores',
  '/scenario',
  '/about',
  '/contact',
  '/terms',
  '/privacy',
  '/legal',
  '/cancel-policy',
  '/for-business',
]

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function urlEntry(path: string, changefreq: string, priority: string, lastmod?: string | null): string {
  const loc = path === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${path}`
  const lastmodTag = lastmod ? `\n    <lastmod>${escapeXml(lastmod.slice(0, 10))}</lastmod>` : ''
  return `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmodTag}\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.status(405).end()
    return
  }

  const missing = getMissingEnvError()
  if (missing || !db) {
    res.status(500).send('sitemap unavailable')
    return
  }

  const entries: string[] = STATIC_PATHS.map((path) =>
    urlEntry(path, path === '/' ? 'daily' : 'weekly', path === '/' ? '1.0' : '0.6'),
  )

  const { data: orgs, error: orgsError } = await db
    .from('organizations')
    .select('id, slug, updated_at, stores(status, ownership_type)')
    .eq('is_active', true)
    .not('slug', 'is', null)

  if (orgsError) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(503).send('sitemap temporarily unavailable')
  }

  const publicOrgSlugById = new Map<string, string>()
  for (const org of orgs ?? []) {
    const slug = (org as { slug: string | null }).slug
    if (!slug || !hasPublicStore(org.stores)) continue
    publicOrgSlugById.set((org as { id: string }).id, slug)
    entries.push(urlEntry(`/${slug}`, 'daily', '0.8', (org as { updated_at?: string }).updated_at))
  }

  // 店舗ページとエリアページ（#1361）。店舗の基準は画面と同じ（臨時・休止・事務所を除く）
  try {
    const stores = await listPublicStores(db, await listPublicOrganizations(db))
    const areas = new Set<string>()
    for (const store of stores) {
      entries.push(urlEntry(storePagePath(store.organization.slug, store.id), 'daily', '0.7'))
      if (store.area) {
        areas.add(areaPath(store.area.prefecture))
        if (store.area.city) areas.add(areaPath(store.area.prefecture, store.area.city))
      }
    }
    for (const path of areas) entries.push(urlEntry(path, 'daily', '0.7'))
  } catch {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(503).send('sitemap temporarily unavailable')
  }

  const { data: scenarios, error: scenariosError } = await db
    .from('public_scenarios')
    .select('slug, updated_at, organization_id')
    .not('slug', 'is', null)

  if (scenariosError) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(503).send('sitemap temporarily unavailable')
  }

  const seenSlug = new Set<string>()
  for (const row of scenarios ?? []) {
    const slug = (row as { slug: string | null }).slug
    if (!slug || seenSlug.has(slug)) continue
    seenSlug.add(slug)
    entries.push(urlEntry(`/scenario/${slug}`, 'daily', '0.9', (row as { updated_at?: string }).updated_at))
  }

  // 団体ごとの作品ページ（/{団体}/scenario/{作品}）。画面・最初の HTML とも自分自身を正規URLにしている（2026-12）
  const seenOrgScenario = new Set<string>()
  for (const row of scenarios ?? []) {
    const { slug, organization_id: orgId, updated_at: updatedAt } = row as { slug: string | null; organization_id?: string | null; updated_at?: string }
    const orgSlug = orgId ? publicOrgSlugById.get(orgId) : undefined
    if (!slug || !orgSlug) continue
    const path = `/${orgSlug}/scenario/${slug}`
    if (seenOrgScenario.has(path)) continue
    seenOrgScenario.add(path)
    entries.push(urlEntry(path, 'daily', '0.8', updatedAt))
  }

  const { data: posts, error: postsError } = await db
    .from('blog_posts')
    .select('slug, updated_at, published_at')
    .eq('is_published', true)
    .not('slug', 'is', null)

  if (postsError) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(503).send('sitemap temporarily unavailable')
  }

  const seenBlog = new Set<string>()
  for (const row of posts ?? []) {
    const slug = (row as { slug: string | null }).slug
    if (!slug || seenBlog.has(slug)) continue
    seenBlog.add(slug)
    entries.push(
      urlEntry(
        `/blog/${slug}`,
        'weekly',
        '0.5',
        (row as { updated_at?: string; published_at?: string }).updated_at
          || (row as { published_at?: string }).published_at,
      ),
    )
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`

  res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
  res.status(200).send(xml)
}
