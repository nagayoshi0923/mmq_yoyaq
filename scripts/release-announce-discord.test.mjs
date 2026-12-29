import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAnnouncement,
  cleanTitle,
  discordTarget,
  formatContent,
  parseNotice,
  prNumbersFromCommitMessages,
} from './release-announce-discord.mjs'

test('タイトルから待機中の印・種類・本番反映の言い回しを外す', () => {
  assert.equal(cleanTitle('【🛑待機中】fix(top): 新作一覧を選んだエリアで絞る'), '新作一覧を選んだエリアで絞る')
  assert.equal(cleanTitle('【🛑待機中】fix(seo): 団体の作品ページの正規URLをそろえる件（#1450）を本番へ反映'), '団体の作品ページの正規URLをそろえる件')
  assert.equal(cleanTitle('【✅本番反映可】feat: 店舗名を出す (#1387)'), '店舗名を出す')
  assert.equal(cleanTitle('fix: デモ参加者へのリマインドを送らない（#1358）を本番へ反映'), 'デモ参加者へのリマインドを送らない')
})

test('お知らせ欄の文・画面・画像を分ける', () => {
  const body = [
    '## 何を直したか',
    '- 中身',
    '',
    '## お知らせ',
    '<!-- スタッフ向け -->',
    'MMQトップでエリアを選ぶと、新作一覧もそのエリアの作品だけになりました。',
    '画面: /queens-waltz トップ',
    '- 画面：https://mmq.game/',
    '画面: https://evil.example.com/',
    '![見本](https://github.com/user-attachments/assets/abc)',
    '',
    '## 確認',
    '- vitest',
  ].join('\n')
  const n = parseNotice(body)
  assert.equal(n.text, 'MMQトップでエリアを選ぶと、新作一覧もそのエリアの作品だけになりました。')
  assert.deepEqual(n.screens, [
    { url: 'https://mmq.game/queens-waltz', label: 'トップ' },
    { url: 'https://mmq.game/', label: '' },
  ])
  assert.deepEqual(n.images, [{ url: 'https://github.com/user-attachments/assets/abc', label: '見本' }])
  assert.equal(n.skip, false)
})

test('お知らせ欄が本文の最後でも読める・小見出しは欄の中に含める', () => {
  const n = parseNotice('## お知らせ\n### お客様向け\n予約がしやすくなりました')
  assert.equal(n.text, '### お客様向け\n予約がしやすくなりました')
})

test('お知らせ「なし」・ラベル・内部変更は載せない', () => {
  assert.equal(buildAnnouncement({ number: 1, title: 'fix: x', body: '## お知らせ\nなし\n' }), null)
  assert.equal(buildAnnouncement({ number: 2, title: 'fix: x', body: '', labels: [{ name: 'お知らせなし' }] }), null)
  assert.equal(buildAnnouncement({ number: 3, title: '【🛑待機中】chore: CIを直す', body: '' }), null)
  assert.equal(buildAnnouncement({ number: 4, title: 'docs: 手順', body: '' }), null)
  // テンプレートのまま空の欄は、欄が無いのと同じ
  assert.equal(buildAnnouncement({ number: 6, title: 'chore: x', body: '## お知らせ\n<!-- 書き方 -->\n\n## 関連Issue' }), null)
  // 内部変更の種類でも、お知らせ欄を書いたら載せる
  assert.equal(buildAnnouncement({ number: 5, title: 'chore: x', body: '## お知らせ\n載せたい' }).text, '載せたい')
})

test('欄が無い PR はタイトルだけ載せる', () => {
  const a = buildAnnouncement({ number: 1452, title: '【🛑待機中】fix(top): 新作一覧を絞る', body: '## 何を直したか\n- x' })
  assert.deepEqual(a, { number: 1452, title: '新作一覧を絞る', text: '', screens: [], images: [] })
  assert.equal(formatContent(a, { heading: '📢' }), '📢\n**新作一覧を絞る**')
})

test('まとめ PR のコミット1行目から PR 番号を拾う', () => {
  assert.deepEqual(
    prNumbersFromCommitMessages(['fix: a (#1450)\n\n本文 (#9)', 'feat: b (#1448) (#1449)', 'Merge branch', 'fix: a (#1450)']),
    [1450, 1448, 1449],
  )
})

test('送り先は Webhook を優先し、無ければ bot とチャンネル', () => {
  assert.equal(discordTarget({}), null)
  assert.equal(discordTarget({ DISCORD_BOT_TOKEN: 't' }), null)
  assert.equal(discordTarget({ DISCORD_RELEASE_WEBHOOK_URL: 'https://discord.com/api/webhooks/1/x' }).url, 'https://discord.com/api/webhooks/1/x?wait=true')
  const bot = discordTarget({ DISCORD_BOT_TOKEN: 't', DISCORD_RELEASE_CHANNEL_ID: '123' })
  assert.equal(bot.url, 'https://discord.com/api/v10/channels/123/messages')
  assert.equal(bot.headers.Authorization, 'Bot t')
})
