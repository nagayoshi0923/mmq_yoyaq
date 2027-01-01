import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderSeoShell, hasPublicStore, SEO_BOOT_TIMEOUT_MS, serializeJsonLd } from '../../api/_lib/seoShell'
import routes from '../../vercel.json'
const { query, results } = vi.hoisted(() => ({ query: {} as Record<string, any>, results: [] as any[] }))
vi.mock('../../api/_lib/db.js', () => ({ db: { from: () => query } }))
vi.mock('node:fs', () => ({ copyFileSync: vi.fn(), unlinkSync: vi.fn(), readFileSync: () => '<html><head><title>old</title><link rel="canonical" href="https://mmq.game/"><script type="module" src="/assets/app.js"></script></head><body><div id="root"></div></body></html>' }))
import handler from '../../api/seo'
beforeEach(() => {
  results.length = 0
  for (const method of ['select', 'eq', 'not', 'order', 'limit', 'in', 'gte', 'lte']) query[method] = vi.fn(() => query)
  query.maybeSingle = vi.fn(async () => results.shift())
  query.then = (resolve: any) => Promise.resolve(results.shift()).then(resolve)
})
function response() {
  const r: any = { code: 0, html: '', headers: {} }
  r.setHeader = (k: string,v: string) => { r.headers[k] = v }
  r.status = (s: number) => { r.code=s; return r }
  r.send = (s: string) => { r.html=s; return r }
  r.end = () => r
  return r
}
describe('公開SEO', () => {
  it('同じアプリJSを残し、本文を初期HTMLに入れ、メタ情報を一重にする', () => {
    const html=renderSeoShell('<head><title>old</title><meta name="description" content="old"><link rel="canonical" href="/"><script src="/app.js"></script></head><div id="root"></div>', {title:'作品 <a>', description:'"説明"',canonical:'https://mmq.game/scenario/a',body:'<h1>作品</h1>'})
    expect(html.match(/<title>/g)).toHaveLength(1)
    expect(html.match(/rel="canonical"/g)).toHaveLength(1)
    expect(html).toContain('作品 &lt;a&gt;')
    expect(html).toContain('<h1>作品</h1>')
    expect(html).toContain('src="/app.js"')
  })
  it('JS が動く端末では準備中の本文を隠して「読み込み中」を出し、本文とメタ情報は HTML に残す（2026-10-25 初期の平文一覧）', () => {
    const shell='<html><head><meta charset="UTF-8"><title>old</title><script type="module" src="/assets/app.js"></script><link rel="stylesheet" href="/assets/app.css"></head><body><div id="root"></div></body></html>'
    const html=renderSeoShell(shell, {title:'MMQ', description:'説明', canonical:'https://mmq.game/', body:'<h1>MMQ</h1><ul><li><a href="/queens-waltz">クインズワルツ</a></li></ul>', noindex:false})
    // 本文・リンク・メタ情報は残す（検索向けの情報は変えない）
    expect(html).toContain('<h1>MMQ</h1><ul><li><a href="/queens-waltz">クインズワルツ</a></li></ul>')
    expect(html).toContain('<meta name="robots" content="index, follow">')
    expect(html).toContain('<link rel="canonical" href="https://mmq.game/">')
    // 準備中の印を付ける script は CSS より前（CSS を待たずに実行し、最初の描画で本文を隠す）
    const boot=html.indexOf("classList.add('mmq-booting')"), css=html.indexOf('rel="stylesheet"')
    expect(boot).toBeGreaterThan(0); expect(boot).toBeLessThan(css)
    expect(html).toContain('html.mmq-booting [data-seo-shell]{display:none}')
    // 読み込み中は既定では出さない（JS 無効のときは本文だけ）。失敗の案内も既定では出さない
    expect(html).toContain('.mmq-boot-loading,.mmq-boot-failed-msg{display:none}')
    // html の状態の印と要素のクラスは別の名前（html 自身が display:none に一致しない）
    const hiddenSelectors=html.match(/\.mmq-boot-loading,\.mmq-boot-failed-msg\{display:none\}/)![0]
    for (const state of ['mmq-booting','mmq-boot-timeout']) expect(hiddenSelectors).not.toContain(state)
    expect(html).toContain("d.classList.add('mmq-boot-timeout')")
    expect(html).toContain('<div id="root"><div class="mmq-boot-loading" role="status" aria-live="polite">読み込み中…</div><main data-seo-shell')
    expect(html).toContain('<button type="button" onclick="location.reload()">再読み込み</button>')
    expect(html).toContain(`},${SEO_BOOT_TIMEOUT_MS})`)
    expect(html.split("classList.add('mmq-booting')")).toHaveLength(2)
  })
  it('stylesheet が無い HTML でも head の終わりに入れる', () => {
    const html=renderSeoShell('<head><title>old</title></head><div id="root"></div>', {title:'t', description:'d', canonical:'https://mmq.game/x', body:'<p>本文</p>', noindex:true})
    expect(html.indexOf("classList.add('mmq-booting')")).toBeLessThan(html.indexOf('</head>'))
    expect(html).toContain('<meta name="robots" content="noindex, follow">')
  })
  it('通常アクセスとbotで配信経路を分けない', () => {
    for(const route of routes.rewrites.filter(r=>r.destination.startsWith('/api/seo'))) expect(route).not.toHaveProperty('has')
    expect(routes.rewrites.some(r=>r.source==='/:org/scenario/:slug')).toBe(true)
  })
  it('既存の静的ページを組織の404へ変えない', async () => {
    for(const slug of ['terms','privacy','about','contact','cancel-policy']) {
      const res=response();await handler({method:'GET',query:{kind:'org',slug}} as any,res);expect(res.code).toBe(200)
    }
  })
  it('検索入口と公開店舗一覧を維持し、事務所を公開一覧に載せない', async () => {
    expect(hasPublicStore([{status:'active',ownership_type:'office'}])).toBe(false)
    expect(hasPublicStore([{status:'active',ownership_type:'company'}])).toBe(true)
    results.push({data:[{title:'作品',slug:'work'}],error:null})
    const res=response(); await handler({method:'GET',query:{kind:'org',slug:'scenario'}} as any,res)
    expect(res.code).toBe(200); expect(res.html).toContain('/scenario/work')
  })
  it('存在しない作品は200ではなく404を返す', async () => {
    results.push({data:null,error:null});const res=response()
    await handler({method:'GET',query:{kind:'scenario',slug:'absent'}} as any,res)
    expect(res.code).toBe(404);expect(res.headers['X-Robots-Tag']).toBe('noindex')
  })
  it('DBエラーを不存在と誤認せず503、キャッシュなしにする', async () => {
    results.push({data:null,error:{message:'outage'}});const res=response()
    await handler({method:'GET',query:{kind:'scenario',slug:'work'}} as any,res)
    expect(res.code).toBe(503);expect(res.headers['Cache-Control']).toBe('no-store')
  })
  it('組織作品は組織IDで絞り込み、個別canonicalと本文を返す', async () => {
    results.push({data:{id:'org-a',name:'団体A'},error:null},{data:{title:'作品',description:'公開のあらすじ',author:'作者',player_count_min:5,player_count_max:5,duration:120},error:null})
    const res=response(); await handler({method:'GET',query:{kind:'scenario',org:'shop',slug:'work'}} as any,res)
    expect(res.code).toBe(200);expect(query.eq).toHaveBeenCalledWith('organization_id','org-a')
    expect(res.html).toContain('https://mmq.game/shop/scenario/work');expect(res.html).toContain('参加人数：5人')
    expect(res.html).toContain('<title>作品の公演日程・予約｜団体A | マーダーミステリー MMQ</title>')
    expect(res.html).toContain('/assets/app.js')
  })
  it('認証・クーポン等の既存入口をDBに依存させない', async () => {
    const res=response();await handler({method:'GET',query:{kind:'org',slug:'coupon-claim'}} as any,res)
    expect(res.code).toBe(200);expect(res.headers['X-Robots-Tag']).toBe('noindex');expect(query.eq).not.toHaveBeenCalled()
  })

  it('構造化データは </script> で抜けないように書く（#1362）', () => {
    const json=serializeJsonLd({name:'</script><script>alert(1)</script>'})
    expect(json).not.toContain('</script>')
    expect(JSON.parse(json).name).toBe('</script><script>alert(1)</script>')
    const html=renderSeoShell('<head><title>old</title></head><div id="root"></div>', {title:'t',description:'d',canonical:'https://mmq.game/',body:'',jsonLd:[{'@type':'WebSite'}]})
    expect(html).toContain('<script type="application/ld+json">{"@type":"WebSite"}</script>')
  })
  it('作品ページに公演している団体と直近の公開公演（JST・空席）を出し、Event の構造化データを付ける（#1360・#1362）', async () => {
    const orgs={data:[{id:'o1',slug:'qw',name:'クインズワルツ'}],error:null}
    const stores={data:[{id:'s1',organization_id:'o1',name:'クインズワルツ高田馬場店',address:'東京都新宿区高田馬場4-2-31',status:'active'}],error:null}
    results.push(
      {data:{id:'os1',organization_id:'o1',title:'作品',description:'あらすじ',author:'作者'},error:null},
      orgs, stores,
      {data:[{id:'os1',organization_id:'o1'}],error:null},
      {data:[
        {id:'e1',date:'2026-12-12',start_time:'20:00:00',store_id:'s1',organization_id:'o1',organization_scenario_id:'os1',max_participants:6,current_participants:2},
        {id:'e2',date:'2026-12-13',start_time:'13:00:00',store_id:'s1',organization_id:'o1',organization_scenario_id:'os1',max_participants:6,current_participants:6},
      ],error:null},
    )
    const res=response(); await handler({method:'GET',query:{kind:'scenario',slug:'work'}} as any,res)
    expect(res.code).toBe(200)
    expect(res.html).toContain('<title>作品のあらすじ・人数・公演店舗 | マーダーミステリー MMQ</title>')
    expect(res.html).toContain('この作品を公演している団体')
    expect(res.html).toContain('<a href="/qw">クインズワルツ</a>')
    expect(res.html).toContain('12/12(土) 20:00 クインズワルツ・高田馬場店（空席あり）')
    expect(res.html).toContain('12/13(日) 13:00 クインズワルツ・高田馬場店（満席）')
    expect(res.html).toContain('"startDate":"2026-12-12T20:00:00+09:00"')
    expect(res.html).toContain('"availability":"https://schema.org/SoldOut"')
    expect(query.in).toHaveBeenCalledWith('category',['open','offsite'])
    expect(query.not).toHaveBeenCalledWith('is_private_booking','is',true)
  })
  it('公開公演が無い作品は「現在公開中の日程はありません」、読めないときは予約画面へ案内する', async () => {
    results.push({data:{id:'os1',organization_id:'o1',title:'作品'},error:null},{data:[],error:null},{data:[],error:null},{data:[],error:null},{data:[],error:null})
    let res=response(); await handler({method:'GET',query:{kind:'scenario',slug:'work'}} as any,res)
    expect(res.html).toContain('現在公開中の日程はありません')
    results.length=0
    results.push({data:{id:'os1',organization_id:'o1',title:'作品'},error:null},{data:null,error:{message:'outage'}})
    res=response(); await handler({method:'GET',query:{kind:'scenario',slug:'work'}} as any,res)
    expect(res.code).toBe(200); expect(res.html).toContain('公演日程・空席は予約画面でご確認ください')
  })
  it('店舗ページ・エリアページ（事務所は出さない。無い店舗は404）（#1361）', async () => {
    const orgs={data:[{id:'o1',slug:'qw',name:'クインズワルツ'}],error:null}
    const stores={data:[
      {id:'s1',organization_id:'o1',name:'クインズワルツ高田馬場店',address:'東京都新宿区高田馬場4-2-31',access_info:'高田馬場駅 徒歩5分',status:'active'},
      {id:'s2',organization_id:'o1',name:'馬場オフィス',address:'東京都新宿区1',status:'active',ownership_type:'office'},
    ],error:null}
    results.push(orgs, stores, {data:[{id:'e1',date:'2026-12-12',start_time:'20:00:00',store_id:'s1',organization_id:'o1',organization_scenario_id:'os1',scenario:'作品',max_participants:6,current_participants:2}],error:null}, {data:[{id:'os1',slug:'work',organization_id:'o1'}],error:null})
    let res=response(); await handler({method:'GET',query:{kind:'store',org:'qw',slug:'s1'}} as any,res)
    expect(res.code).toBe(200)
    expect(res.html).toContain('高田馬場駅 徒歩5分')
    expect(res.html).toContain('<a href="/qw/scenario/work">作品</a>')
    expect(res.html).toContain('"@type":"EntertainmentBusiness"')
    expect(res.html).toContain('https://mmq.game/qw/store/s1')
    results.length=0
    results.push(orgs, stores)
    res=response(); await handler({method:'GET',query:{kind:'store',org:'qw',slug:'s2'}} as any,res)
    expect(res.code).toBe(404)
    results.length=0
    results.push(orgs, stores, {data:[],error:null})
    res=response(); await handler({method:'GET',query:{kind:'area',pref:'東京都',city:'新宿区'}} as any,res)
    expect(res.code).toBe(200)
    expect(res.html).toContain('東京都新宿区のマーダーミステリー店舗・公演')
    expect(res.html).toContain('/qw/store/s1')
    expect(res.html).not.toContain('馬場オフィス')
  })
  it('FAQ ページは本文の Q&A だけを FAQPage にする（#1362）', async () => {
    const res=response(); await handler({method:'GET',query:{kind:'faq'}} as any,res)
    expect(res.code).toBe(200)
    expect(res.html).toContain('"@type":"FAQPage"')
    expect(res.html).toContain('<dt>予約はいつまでにすればいいですか？</dt>')
  })
  it('エリアと店舗の URL を事前描画へ回す', () => {
    expect(routes.rewrites.some(r=>r.source==='/:org/store/:id')).toBe(true)
    expect(routes.rewrites.findIndex(r=>r.source==='/:org/store/:id')).toBeLessThan(routes.rewrites.findIndex(r=>r.source==='/:slug'))
    expect(routes.rewrites.some(r=>r.source==='/area/:pref/:city')).toBe(true)
  })
})
