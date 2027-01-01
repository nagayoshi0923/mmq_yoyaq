import type { VercelRequest, VercelResponse } from '@vercel/node'
import { db } from './_lib/db.js'
import { STATIC_PUBLIC_META, ADMIN_PAGE_IDS, scenarioPageDescription, scenarioPageTitle } from '../src/lib/seo.js'
import { buildPrice } from './_lib/publicScenario.js'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderSeoShell, escapeHtml, hasPublicStore } from './_lib/seoShell.js'
import { listPublicOrganizations, listPublicStores, listUpcomingEvents, UPCOMING_DAYS, type PublicStore, type UpcomingEvent } from './_lib/publicListings.js'
import { areaPath, formatEventDateJst, storePagePath } from '../src/lib/storeArea.js'
import { COMMON_FAQ_DATA, replaceDuplicatedCancellationPolicy } from '../src/lib/commonFaq.js'
import type { SupabaseClient } from '@supabase/supabase-js'

const SITE_ORIGIN = 'https://mmq.game'

const STATIC_PAGES: Record<string, { title: string; description: string; heading: string; body: string }> = {
  ...Object.fromEntries(Object.values(STATIC_PUBLIC_META).map(meta => [meta.path.slice(1) || 'home', { ...meta, heading: meta.title.split(' | ')[0], body: meta.description }])),
  home: {
    title: 'マーダーミステリー（マダミス）公演予約 | MMQ',
    description: 'マーダーミステリー（マダミス）の公演検索・予約。全国の店舗から作品を探して、そのまま予約できます。',
    heading: 'マーダーミステリー（マダミス）公演予約',
    body: 'MMQは全国の店舗のマーダーミステリー公演を検索し、予約できるサービスです。',
  },
  guide: {
    title: 'マーダーミステリーとは・予約の使い方 | MMQ',
    description: 'マーダーミステリー（マダミス）の遊び方と、MMQでの公演の探し方・予約手順。',
    heading: 'マーダーミステリー（マダミス）とは',
    body: 'マーダーミステリーは、参加者が物語の登場人物になりきり、会話と推理で事件の真相を探る体験型ゲームです。MMQから公演を予約できます。',
  },
  faq: {
    title: 'よくある質問 | マーダーミステリー予約 MMQ',
    description: 'マーダーミステリー公演の予約・キャンセル・初めての参加について。',
    heading: 'よくある質問',
    body: '予約方法、初めての参加、キャンセルについて案内しています。',
  },
  stores: {
    title: '参加店舗一覧 | マーダーミステリー MMQ',
    description: 'MMQで公演を予約できるマーダーミステリー店舗・団体の一覧です。',
    heading: '参加店舗一覧',
    body: 'MMQに参加しているマーダーミステリー店舗・団体の一覧です。',
  },
}

function firstQuery(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

const PRIVATE_ROUTES = new Set([...ADMIN_PAGE_IDS, 'login', 'signup', 'reset-password', 'set-password',
  'complete-profile', 'coupon-present', 'coupon-claim', 'recruitment-response', 'register',
  'start', 'accept-invitation', 'author-dashboard', 'author-login', 'mypage', 'my-page',
  'dashboard', 'admin', 'lp'])

const ORGANIZATION_JSON_LD = {
  '@context': 'https://schema.org', '@type': 'Organization', name: 'MMQ', url: `${SITE_ORIGIN}/`,
  description: 'マーダーミステリー（マダミス）の公演を全国の店舗から探して予約できるサービス',
}
const WEBSITE_JSON_LD = {
  '@context': 'https://schema.org', '@type': 'WebSite', name: 'MMQ', url: `${SITE_ORIGIN}/`, inLanguage: 'ja',
}

function breadcrumb(items: Array<[string, string]>) {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE_ORIGIN + path })),
  }
}

function seatsLabel(event: UpcomingEvent): string {
  return event.hasSeats == null ? '' : event.hasSeats ? '空席あり' : '満席'
}

/** 直近の公開公演の一覧（本文）。showTitle は店舗・エリアのページで作品名を出すとき */
function upcomingHtml(events: UpcomingEvent[] | null, options: { showTitle?: boolean; scenarioPathOf?: (e: UpcomingEvent) => string | null } = {}): string {
  if (events == null) return '<p>公演日程・空席は予約画面でご確認ください。</p>'
  if (events.length === 0) return '<p>現在公開中の日程はありません。</p>'
  return '<ul>' + events.map(e => {
    const where = e.organization ? `${e.organization.name}・${e.storeName}` : e.storeName
    const path = options.scenarioPathOf?.(e)
    const title = options.showTitle && e.scenarioTitle
      ? (path ? `<a href="${escapeHtml(path)}">${escapeHtml(e.scenarioTitle)}</a> ` : `${escapeHtml(e.scenarioTitle)} `) : ''
    const seats = seatsLabel(e)
    return `<li>${title}${escapeHtml(formatEventDateJst(e.date, e.startTime))} ${escapeHtml(where)}${seats ? `（${seats}）` : ''}</li>`
  }).join('') + '</ul>'
}

/** 公演を schema.org の Event に（本文に出している日時・会場・空席だけ） */
function eventJsonLd(e: UpcomingEvent, title: string, url: string, store?: PublicStore | null, price?: number | null) {
  return {
    '@context': 'https://schema.org', '@type': 'Event',
    name: `${title}（マーダーミステリー公演）`,
    startDate: e.startTime ? `${e.date}T${e.startTime.slice(0, 5)}:00+09:00` : e.date,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    location: { '@type': 'Place', name: e.storeName, ...(store?.address ? { address: store.address } : {}) },
    ...(e.organization ? { organizer: { '@type': 'Organization', name: e.organization.name, url: `${SITE_ORIGIN}/${e.organization.slug}` } } : {}),
    url,
    ...(e.hasSeats != null ? { offers: {
      '@type': 'Offer', url, priceCurrency: 'JPY', ...(price != null ? { price } : {}),
      availability: e.hasSeats ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
    } } : {}),
  }
}

/** 一覧ページで使う団体・店舗を 1 度に読む */
async function loadDirectory(client: SupabaseClient) {
  const orgs = await listPublicOrganizations(client)
  const stores = await listPublicStores(client, orgs)
  return { orgs, stores }
}

function storeListHtml(stores: PublicStore[]): string {
  return '<ul>' + stores.map(store => `<li><a href="${escapeHtml(storePagePath(store.organization.slug, store.id))}">${escapeHtml(store.name)}</a>（${escapeHtml(store.organization.name)}${store.address ? `・${escapeHtml(store.address)}` : ''}）</li>`).join('') + '</ul>'
}

/** 公演の作品（organization_scenarios の id）から、団体別の作品ページの URL を引く */
async function scenarioPathsFor(client: SupabaseClient, events: UpcomingEvent[]): Promise<Map<string, string>> {
  const ids = [...new Set(events.map(e => e.organizationScenarioId).filter((id): id is string => !!id))]
  if (ids.length === 0) return new Map()
  const { data, error } = await client.from('public_scenarios').select('id, slug, organization_id').in('id', ids)
  if (error) throw error
  const out = new Map<string, string>()
  for (const row of data ?? []) {
    const ev = events.find(e => e.organizationScenarioId === row.id)
    if (row.slug && ev?.organization) out.set(row.id, `/${encodeURIComponent(ev.organization.slug)}/scenario/${encodeURIComponent(row.slug)}`)
  }
  return out
}

// Vercel includes the exact Vite output, including hashed JS/CSS assets.
let shell: string | undefined
function getShell() {
  return shell ??= readFileSync(resolve(process.cwd(), 'dist/app.html'), 'utf8')
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end()
  const kind = firstQuery(req.query.kind) || 'home'
  const slug = firstQuery(req.query.slug)
  const orgSlug = firstQuery(req.query.org)
  const path = kind === 'home' ? '/' : kind === 'org' ? `/${slug}`
    : kind === 'scenario' && slug ? `${orgSlug ? `/${orgSlug}` : ''}/scenario/${slug}`
    : kind === 'blog' ? `/blog/${slug}`
    : kind === 'store' ? storePagePath(orgSlug, slug)
    : kind === 'area' ? areaPath(firstQuery(req.query.pref), firstQuery(req.query.city) || null)
    : `/${kind}`

  function send(title: string, description: string, body: string, status = 200, noindex = false, jsonLd: unknown[] = []) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader('Cache-Control', status === 200 && !noindex
      ? 'public, s-maxage=300, stale-while-revalidate=600' : 'no-store')
    if (noindex) res.setHeader('X-Robots-Tag', 'noindex')
    const html = renderSeoShell(getShell(), {title, description, canonical: SITE_ORIGIN + path, body, noindex, jsonLd})
    return req.method === 'HEAD' ? res.status(status).end() : res.status(status).send(html)
  }
  const unavailable = () => send('一時的に読み込めません | MMQ', '時間をおいて再度お試しください。',
    '<h1>一時的に読み込めません</h1><p>時間をおいて再度お試しください。</p>', 503, true)
  const missing = () => send('ページが見つかりません | MMQ', 'ページが見つかりません。',
    '<h1>ページが見つかりません</h1><a href="/">公演を探す</a>', 404, true)
  const list = (rows: Array<{slug: string; title: string}>, prefix = '/scenario/') =>
    '<ul>' + rows.map(row => `<li><a href="${prefix}${encodeURIComponent(row.slug)}">${escapeHtml(row.title)}</a></li>`).join('') + '</ul>'

  try {
    if (kind === 'org' && PRIVATE_ROUTES.has(slug) && !STATIC_PAGES[slug]) {
      return send('MMQ', 'マーダーミステリー公演予約', '', 200, true)
    }
    const staticPage = STATIC_PAGES[kind === 'org' ? slug : kind]
    if (staticPage && !(kind === 'scenario' && slug)) {
      let links = ''
      if (['home', 'scenario', 'stores'].includes(kind === 'org' ? slug : kind)) {
        if (!db) return unavailable()
        const {data: rows, error} = await db.from('public_scenarios')
          .select('title, slug').not('slug', 'is', null).order('title').limit(1000)
        if (error) return unavailable()
        const unique = [...new Map((rows ?? []).map(row => [row.slug, row])).values()]
        links = '<h2>公開中の作品</h2>' + list(unique)
      }
      if (['home', 'stores'].includes(kind === 'org' ? slug : kind)) {
        if (!db) return unavailable()
        const {data: orgs, error} = await db.from('organizations')
          .select('name, slug, stores(status, ownership_type)').eq('is_active', true).not('slug', 'is', null)
        if (error) return unavailable()
        const publicOrgs = (orgs ?? []).filter(org => hasPublicStore(org.stores))
        const orgLinks = '<h2>公演を予約できる店舗・団体</h2>' + list(publicOrgs.map(org => ({slug:org.slug, title:org.name})), '/')
        links = orgLinks + (kind === 'stores' || slug === 'stores' ? '' : links)
      }
      const page = kind === 'org' ? slug : kind
      const jsonLd: unknown[] = []
      if (page === 'home') jsonLd.push(ORGANIZATION_JSON_LD, WEBSITE_JSON_LD)
      if (page === 'faq') {
        // 本文に出す Q&A だけを FAQPage に入れる（画面の /faq と同じ共通の質問）
        const faq = COMMON_FAQ_DATA.map(replaceDuplicatedCancellationPolicy)
        links += '<dl>' + faq.map(item => `<dt>${escapeHtml(item.question)}</dt><dd style="white-space:pre-line">${escapeHtml(item.answer)}</dd>`).join('') + '</dl>'
        jsonLd.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(item => ({
          '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })) })
      }
      if (page === 'stores' && db) {
        // 店舗一覧は地域（都道府県・区市町村）ごとに、店舗ページとエリアページへのリンクを出す
        try {
          const { stores } = await loadDirectory(db)
          const byPref = new Map<string, PublicStore[]>()
          for (const store of stores) {
            const key = store.area?.prefecture ?? 'その他'
            byPref.set(key, [...(byPref.get(key) ?? []), store])
          }
          links = [...byPref.entries()].map(([pref, list]) => `<h2>${pref === 'その他' ? 'その他' : `<a href="${escapeHtml(areaPath(pref))}">${escapeHtml(pref)}</a>`}のマーダーミステリー店舗</h2>${storeListHtml(list)}`).join('') + links
        } catch { /* 店舗が読めなくても団体の一覧は出す */ }
      }
      if (page !== 'home') jsonLd.push(breadcrumb([['MMQ', '/'], [staticPage.heading, path]]))
      return send(staticPage.title, staticPage.description,
        `<h1>${escapeHtml(staticPage.heading)}</h1><p>${escapeHtml(staticPage.body)}</p>${links}`, 200, false, jsonLd)
    }
    if (!db) return unavailable()
    if (kind === 'scenario' && slug) {
      let query = db.from('public_scenarios')
        .select('id, organization_id, title, description, author, slug, player_count_min, player_count_max, duration, participation_fee, participation_costs')
        .eq('slug', slug)
      let orgName: string | null = null
      if (orgSlug) {
        const {data: org, error} = await db.from('organizations').select('id, name')
          .eq('slug', orgSlug).eq('is_active', true).maybeSingle()
        if (error) return unavailable()
        if (!org) return missing()
        orgName = org.name
        query = query.eq('organization_id', org.id)
      }
      const {data, error} = await query.order('organization_id').limit(1).maybeSingle()
      if (error) return unavailable()
      if (!data) return missing()
      const title = data.title || slug
      const description = data.description || `マーダーミステリー作品「${title}」の公演日程・予約。`
      const price = orgSlug ? buildPrice(data.participation_costs, data.participation_fee) : null
      const details = [data.author && `作者：${data.author}`,
        data.player_count_min != null && `参加人数：${data.player_count_min}${data.player_count_max != null && data.player_count_max !== data.player_count_min ? '〜' + data.player_count_max : ''}人`,
        data.duration != null && `所要時間：${data.duration}分`,
        price?.display && `料金：${price.display}`,
        !orgSlug && '料金：公演している団体のページでご確認ください'].filter(Boolean)

      // この作品を公演している団体・店舗と、直近の公開公演（#1360）。読めなければ日程の段は「予約画面で確認」にする
      let events: UpcomingEvent[] | null = null
      let hosts: Array<{ slug: string; name: string }> = []
      let storeById = new Map<string, PublicStore>()
      try {
        const { orgs, stores } = await loadDirectory(db)
        storeById = new Map(stores.map(st => [st.id, st]))
        let rowIds: string[] = data.id ? [data.id] : []
        let orgIds: string[] = data.organization_id ? [data.organization_id] : []
        if (!orgSlug) {
          const { data: same, error: sameError } = await db.from('public_scenarios').select('id, organization_id').eq('slug', slug)
          if (sameError) throw sameError
          rowIds = (same ?? []).map(r => r.id)
          orgIds = (same ?? []).map(r => r.organization_id)
        }
        const storeOrgIds = new Set(stores.map(st => st.organization.id))
        hosts = orgs.filter(o => orgIds.includes(o.id) && storeOrgIds.has(o.id)).map(o => ({ slug: o.slug, name: o.name }))
        events = await listUpcomingEvents(db, { organizationScenarioIds: rowIds, limit: 10 }, { orgs, stores })
      } catch { events = null }

      const canonical = SITE_ORIGIN + path
      const hostHtml = hosts.length
        ? '<h2>この作品を公演している団体</h2><ul>' + hosts.map(h => `<li><a href="/${encodeURIComponent(h.slug)}">${escapeHtml(h.name)}</a>（<a href="/${encodeURIComponent(h.slug)}/scenario/${encodeURIComponent(slug)}">${escapeHtml(h.name)}の「${escapeHtml(title)}」</a>）</li>`).join('') + '</ul>'
        : ''
      const jsonLd: unknown[] = [
        { '@context': 'https://schema.org', '@type': 'CreativeWork', name: title, description: description.slice(0, 500),
          ...(data.author ? { author: { '@type': 'Person', name: data.author } } : {}), url: canonical, inLanguage: 'ja' },
        breadcrumb([['MMQ', '/'], ['作品を探す', '/scenario'], [title, path]]),
        ...(events ?? []).map(e => eventJsonLd(e, title, canonical, e.storeId ? storeById.get(e.storeId) : null, price?.normal ?? null)),
      ]
      return send(scenarioPageTitle(title, orgName), scenarioPageDescription({
        title, organizationName: orgName, synopsis: data.description,
        playerCountMin: data.player_count_min, playerCountMax: data.player_count_max, duration: data.duration,
      }),
        `<h1>${escapeHtml(title)}</h1><p style="white-space:pre-line">${escapeHtml(description)}</p>` +
        details.map(text => `<p>${escapeHtml(String(text))}</p>`).join('') + hostHtml +
        `<h2>直近の公演（${UPCOMING_DAYS}日以内）</h2>` + upcomingHtml(events) +
        '<p>空席・料金のくわしい内容と予約は予約画面でご確認ください。</p>', 200, false, jsonLd)
    }
    if (kind === 'org' && slug) {
      const {data: org, error} = await db.from('organizations').select('id, name')
        .eq('slug', slug).eq('is_active', true).maybeSingle()
      if (error) return unavailable()
      if (!org) return missing()
      const {data: rows, error: listError} = await db.from('public_scenarios').select('title, slug')
        .eq('organization_id', org.id).not('slug', 'is', null).order('title').limit(1000)
      if (listError) return unavailable()
      const description = `${org.name}のマーダーミステリー公演を検索・予約できます。`
      let storesHtml = ''
      try {
        const stores = await listPublicStores(db, [{ id: org.id, slug, name: org.name }], org.id)
        if (stores.length) storesHtml = '<h2>店舗</h2>' + storeListHtml(stores)
      } catch { /* 店舗が読めなくても作品の一覧は出す */ }
      return send(`${org.name} | マーダーミステリー予約 | MMQ`, description,
        `<h1>${escapeHtml(org.name)}</h1><p>${escapeHtml(description)}</p>${storesHtml}<h2>公演作品</h2>` +
        list(rows ?? [], `/${encodeURIComponent(slug)}/scenario/`), 200, false,
        [{ '@context': 'https://schema.org', '@type': 'Organization', name: org.name, url: SITE_ORIGIN + path }, breadcrumb([['MMQ', '/'], [org.name, path]])])
    }
    if (kind === 'store' && slug && orgSlug) {
      const { orgs, stores } = await loadDirectory(db)
      const store = stores.find(st => st.id === slug && st.organization.slug === orgSlug)
      if (!store) return missing()
      const events = await listUpcomingEvents(db, { storeIds: [store.id], limit: 15 }, { orgs, stores })
      const scenarioPaths = await scenarioPathsFor(db, events)
      const area = store.area
      const title = `${store.name}（${store.organization.name}）`
      const description = `${store.organization.name}の${store.name}${area ? `（${area.prefecture}${area.city ?? ''}）` : ''}のマーダーミステリー公演の日程と空席。`
      const facts = [
        `団体：<a href="/${encodeURIComponent(store.organization.slug)}">${escapeHtml(store.organization.name)}</a>`,
        store.address && `住所：${escapeHtml(store.address)}`,
        store.accessInfo && `アクセス：${escapeHtml(store.accessInfo)}`,
        area && `エリア：<a href="${escapeHtml(areaPath(area.prefecture))}">${escapeHtml(area.prefecture)}</a>${area.city ? ` › <a href="${escapeHtml(areaPath(area.prefecture, area.city))}">${escapeHtml(area.city)}</a>` : ''}`,
      ].filter(Boolean)
      const playing = [...new Map(events.filter(e => e.organizationScenarioId && scenarioPaths.get(e.organizationScenarioId))
        .map(e => [e.organizationScenarioId!, e])).values()]
      const url = SITE_ORIGIN + path
      return send(`${title} | マーダーミステリー公演予約 | MMQ`, description,
        `<h1>${escapeHtml(title)}</h1>` + facts.map(f => `<p>${f}</p>`).join('') +
        (playing.length ? '<h2>この店舗で公演している作品</h2><ul>' + playing.map(e => `<li><a href="${escapeHtml(scenarioPaths.get(e.organizationScenarioId!)!)}">${escapeHtml(e.scenarioTitle)}</a></li>`).join('') + '</ul>' : '') +
        `<h2>直近の公演（${UPCOMING_DAYS}日以内）</h2>` + upcomingHtml(events, { showTitle: true, scenarioPathOf: e => e.organizationScenarioId ? scenarioPaths.get(e.organizationScenarioId) ?? null : null }) +
        `<p><a href="/${encodeURIComponent(store.organization.slug)}">${escapeHtml(store.organization.name)}の公演スケジュール・予約</a></p>`, 200, false, [
        { '@context': 'https://schema.org', '@type': 'EntertainmentBusiness', name: store.name, url,
          ...(store.address ? { address: store.address } : {}),
          parentOrganization: { '@type': 'Organization', name: store.organization.name, url: `${SITE_ORIGIN}/${store.organization.slug}` } },
        breadcrumb([['MMQ', '/'], ['店舗一覧', '/stores'], [store.name, path]]),
        ...events.map(e => eventJsonLd(e, e.scenarioTitle || 'マーダーミステリー', e.organizationScenarioId && scenarioPaths.get(e.organizationScenarioId) ? SITE_ORIGIN + scenarioPaths.get(e.organizationScenarioId)! : url, store)),
      ])
    }
    if (kind === 'area') {
      const pref = firstQuery(req.query.pref)
      const city = firstQuery(req.query.city) || null
      if (!pref) return missing()
      const { orgs, stores } = await loadDirectory(db)
      const inArea = stores.filter(st => st.area?.prefecture === pref && (!city || st.area?.city === city))
      if (inArea.length === 0) return missing()
      const place = `${pref}${city ?? ''}`
      const events = await listUpcomingEvents(db, { storeIds: inArea.map(st => st.id), limit: 20 }, { orgs, stores })
      const scenarioPaths = await scenarioPathsFor(db, events)
      const cities = city ? [] : [...new Set(inArea.map(st => st.area?.city).filter((c): c is string => !!c))]
      const description = `${place}のマーダーミステリー（マダミス）店舗と、直近の公演日程・空席。`
      return send(`${place}のマーダーミステリー店舗・公演 | MMQ`, description,
        `<h1>${escapeHtml(place)}のマーダーミステリー店舗・公演</h1><p>${escapeHtml(description)}</p>` +
        (cities.length > 1 ? '<h2>地域</h2><ul>' + cities.map(c => `<li><a href="${escapeHtml(areaPath(pref, c))}">${escapeHtml(c)}</a></li>`).join('') + '</ul>' : '') +
        '<h2>店舗</h2>' + storeListHtml(inArea) +
        `<h2>直近の公演（${UPCOMING_DAYS}日以内）</h2>` + upcomingHtml(events, { showTitle: true, scenarioPathOf: e => e.organizationScenarioId ? scenarioPaths.get(e.organizationScenarioId) ?? null : null }),
        200, false, [breadcrumb([['MMQ', '/'], ['店舗一覧', '/stores'], [pref, areaPath(pref)], ...(city ? [[city, path] as [string, string]] : [])])])
    }
    if (kind === 'blog' && slug) {
      const {data, error} = await db.from('blog_posts').select('title, excerpt, content')
        .eq('slug', slug).eq('is_published', true).maybeSingle()
      if (error) return unavailable()
      if (!data) return missing()
      return send(`${data.title} | MMQ`, data.excerpt || data.title,
        `<h1>${escapeHtml(data.title)}</h1><div style="white-space:pre-line">${escapeHtml(data.content || data.excerpt || '')}</div>`)
    }
    return missing()
  } catch {
    // Never turn a data outage into a cacheable "not found" page.
    return unavailable()
  }
}
