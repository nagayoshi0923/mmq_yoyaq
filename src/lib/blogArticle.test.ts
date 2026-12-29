import { describe, expect, it } from 'vitest'
import {
  articleHeadings,
  buildAiArticlePrompt,
  articleReferences,
  characterMatches,
  featuredWorkIds,
  insertLineAt,
  parseArticleBlocks,
  parseInline,
  splitTitleLines,
  tagLine,
  tagShortcode,
  workLine,
} from './blogArticle'

describe('parseArticleBlocks（特集記事の本文を部品に分ける）', () => {
  it('見出し・文章・作品カード・タグの一覧・キャラ・画像を見分ける', () => {
    const blocks = parseArticleBlocks([
      '## まずはここから',
      '推理が初めての人へ。',
      '[[作品:aaa]]',
      '[[タグ:推理重視|除く:bbb, ccc]]',
      '[[キャラ:ddd:c1]]',
      '![卓のようす](https://example.com/a.png)',
      '- 箇条書き',
      '',
    ].join('\n'))
    expect(blocks).toEqual([
      { kind: 'h2', text: 'まずはここから' },
      { kind: 'paragraph', text: '推理が初めての人へ。' },
      { kind: 'work', scenarioId: 'aaa' },
      { kind: 'tag', tag: '推理重視', excludeIds: ['bbb', 'ccc'] },
      { kind: 'character', scenarioId: 'ddd', characterId: 'c1' },
      { kind: 'image', caption: '卓のようす', url: 'https://example.com/a.png' },
      { kind: 'list_item', text: '箇条書き' },
      { kind: 'spacer' },
    ])
  })

  it('文の途中の [[作品:…]] は部品にしない（1行まるごとのときだけ）', () => {
    expect(parseArticleBlocks('おすすめは [[作品:aaa]] です')).toEqual([{ kind: 'paragraph', text: 'おすすめは [[作品:aaa]] です' }])
  })

  it('読み込む作品ID・タグ・作品カードで出した作品・目次を集める', () => {
    const blocks = parseArticleBlocks('## A\n[[作品:x]]\n[[キャラ:y:1]]\n## B\n[[タグ:泣ける]]\n[[作品:x]]')
    expect(articleReferences(blocks)).toEqual({ scenarioIds: ['x', 'y'], scenarioRefs: [], tags: ['泣ける'] })
    expect([...featuredWorkIds(blocks)]).toEqual(['x'])
    expect(articleHeadings(blocks)).toEqual(['A', 'B'])
  })
})

describe('管理画面の差し込み', () => {
  it('外す作品が無ければ除くを付けない', () => {
    expect(tagShortcode('推理重視')).toBe('[[タグ:推理重視]]')
    expect(tagShortcode('推理重視', ['a', 'b'])).toBe('[[タグ:推理重視|除く:a,b]]')
  })

  it('カーソル位置に1行として入れる（前後の改行を補う）', () => {
    expect(insertLineAt('前の文後の文', 3, '[[作品:x]]')).toEqual({ content: '前の文\n[[作品:x]]\n後の文', cursor: 13 })
    expect(insertLineAt('', 0, '## 見出し')).toEqual({ content: '## 見出し\n', cursor: 7 })
  })

  it('メガネは眼鏡・めがねでも見つける', () => {
    expect(characterMatches({ description: '眼鏡をかけた教師' }, 'メガネ')).toBe(true)
    expect(characterMatches({ description: '館に仕えるメイド' }, 'メガネ')).toBe(false)
    expect(characterMatches({ name: 'メイド長' }, 'メイド')).toBe(true)
  })
})

describe('ふつうの Markdown と URL の行（AI が書いた記事をそのまま貼れる）', () => {
  it('作品ページの URL だけの行は作品カード、リンクの形でもカード', () => {
    expect(parseArticleBlocks([
      'https://mmq.game/scenario/akatsuki',
      'https://mmq.game/queens-waltz/scenario/ningyo',
      '[赤月の人魚](https://mmq.game/queens-waltz/scenario/ningyo)',
      '/queens-waltz/scenario/%E4%BA%BA%E9%AD%9A',
    ].join('\n'))).toEqual([
      { kind: 'work', scenarioId: 'akatsuki', source: 'https://mmq.game/scenario/akatsuki' },
      { kind: 'work', org: 'queens-waltz', scenarioId: 'ningyo', source: 'https://mmq.game/queens-waltz/scenario/ningyo' },
      { kind: 'work', org: 'queens-waltz', scenarioId: 'ningyo', source: '[赤月の人魚](https://mmq.game/queens-waltz/scenario/ningyo)' },
      { kind: 'work', org: 'queens-waltz', scenarioId: '人魚', source: '/queens-waltz/scenario/%E4%BA%BA%E9%AD%9A' },
    ])
  })

  it('カテゴリの一覧 URL はその作品の自動一覧（exclude で外す）', () => {
    expect(parseArticleBlocks('https://mmq.game/scenario?genre=%E6%8E%A8%E7%90%86%E9%87%8D%E8%A6%96&exclude=a,b')).toEqual([
      { kind: 'tag', tag: '推理重視', excludeIds: ['a', 'b'] },
    ])
    expect(parseArticleBlocks(tagLine('推理重視', ['a']))).toEqual([{ kind: 'tag', tag: '推理重視', excludeIds: ['a'] }])
    expect(parseArticleBlocks(workLine('queens-waltz', 'ningyo'))[0]).toMatchObject({ kind: 'work', scenarioId: 'ningyo' })
  })

  it('ほかのサイトの URL や文中の URL はカードにしない', () => {
    expect(parseArticleBlocks('https://example.com/scenario/x')).toEqual([{ kind: 'paragraph', text: 'https://example.com/scenario/x' }])
    expect(parseArticleBlocks('詳しくは https://mmq.game/scenario/x へ')[0].kind).toBe('paragraph')
  })

  it('番号付き・引用・区切り線・* の箇条書きも読む', () => {
    expect(parseArticleBlocks('1. 一つめ\n> 引用\n---\n* 項目')).toEqual([
      { kind: 'ordered_item', number: 1, text: '一つめ' },
      { kind: 'quote', text: '引用' },
      { kind: 'rule' },
      { kind: 'list_item', text: '項目' },
    ])
  })

  it('太字とリンク。javascript: のリンクは文字のまま', () => {
    expect(parseInline('今なら**半額**、[予約](/queens-waltz)へ')).toEqual([
      { kind: 'text', text: '今なら' },
      { kind: 'bold', text: '半額' },
      { kind: 'text', text: '、' },
      { kind: 'link', text: '予約', href: '/queens-waltz' },
      { kind: 'text', text: 'へ' },
    ])
    expect(parseInline('[x](javascript:alert(1))')[0].kind).toBe('text')
  })

  it('AI が頭に書いたタイトル・要約の行を取り出す', () => {
    expect(splitTitleLines('タイトル：年末の3本\n要約：推理重視の作品\n\n## はじめに')).toEqual({ title: '年末の3本', excerpt: '推理重視の作品', content: '## はじめに' })
    expect(splitTitleLines('## はじめに')).toBeNull()
  })

  it('AI への頼み方に、作品ごとのあらすじの冒頭と、要約を書く指示が入る', () => {
    const long = 'あ'.repeat(100)
    const text = buildAiArticlePrompt({
      organizationName: 'クインズワルツ',
      kindLabel: 'カテゴリ特集',
      scenarios: [
        { title: '作品A', url: 'https://mmq.game/qw/scenario/a', genre: ['推理重視'], synopsis: '白い部屋で\n目を覚ます。' },
        { title: '作品B', url: 'https://mmq.game/qw/scenario/b', genre: null, synopsis: long },
        { title: '作品C', url: 'https://mmq.game/qw/scenario/c', genre: [], synopsis: null },
      ],
      categories: ['推理重視'],
    })
    expect(text).toContain('- 作品A｜https://mmq.game/qw/scenario/a｜推理重視｜白い部屋で 目を覚ます。')
    expect(text).toContain(`- 作品B｜https://mmq.game/qw/scenario/b｜—｜${'あ'.repeat(80)}…`)
    expect(text).toContain('- 作品C｜https://mmq.game/qw/scenario/c｜—｜—')
    expect(text).toContain('要約して書いてください')
  })

  it('団体つきの作品 URL は「団体/URL 名」でも参照する（MMQ全体の記事でどの店舗の作品かを決める）', () => {
    const blocks = parseArticleBlocks('https://mmq.game/queenswaltz-sapporo/scenario/x\nhttps://mmq.game/scenario/y\nhttps://mmq.game/scenario?genre=推理重視')
    expect(articleReferences(blocks)).toEqual({ scenarioIds: ['y'], scenarioRefs: ['queenswaltz-sapporo/x'], tags: ['推理重視'] })
  })

  it('URL 名の無い作品（作品IDの URL）は作品IDで引く', () => {
    const id = '123d91c1-6399-4678-8e0a-637b6c57b865'
    const blocks = parseArticleBlocks(`https://mmq.game/queenswaltz-sapporo/scenario/${id}`)
    expect(blocks[0]).toMatchObject({ kind: 'work', org: 'queenswaltz-sapporo', scenarioId: id })
    expect(articleReferences(blocks)).toEqual({ scenarioIds: [id], scenarioRefs: [], tags: [] })
  })
})
