# 本番の更新を Discord に知らせる（お知らせ欄の書き方）

本番（Vercel の Production）へのデプロイが成功すると、`.github/workflows/release-announce-discord.yml` が
前回の本番デプロイから今回までに main へ入った PR を Discord に1件ずつ知らせる。
中身は `scripts/release-announce-discord.mjs`。

## main へ出す PR の本文に「## お知らせ」欄を書く

読むのはスタッフ。専門用語を使わず、どの画面で何が変わったかを1〜3文で書く。

```markdown
## お知らせ
MMQトップでエリアを選ぶと「新作一覧」もそのエリアの作品だけになりました。
札幌店の特別キャンペーンは、新しい「キャンペーン」欄に出ます。
画面: / MMQトップ
画面: /queens-waltz 組織トップ
![予約確認の画面](https://github.com/user-attachments/assets/...)
```

- `画面: /パス 説明` … 本番 `https://mmq.game/パス` をスマホ幅で撮って画像として付ける（ログイン無しで見られる画面だけ）
- 管理画面などログインが要る画面は、PR に画像を貼る（`![説明](URL)`）。その画像を付ける
- 画像は1件4枚まで（撮った画面が先）
- 知らせる必要が無い変更は欄に `なし` とだけ書くか、ラベル `お知らせなし` を付ける
- 欄が無い PR はタイトルを整えた1行だけを載せる。`chore` `ci` `docs` `test` `refactor` `build` で始まるタイトルは載せない
- 「#1450 を本番へ反映」のような PR に欄が無ければ、タイトルにある元の PR の欄を使う

## 送る前に確かめる

```bash
RELEASE_ANNOUNCE_GH_CLI=1 node scripts/release-announce-discord.mjs --prs 1452 --dry-run --out /tmp/announce
```

`/tmp/announce` に投稿の文と画像が出る（送らない）。GitHub の Actions 画面から
「Release announce → Discord」を手動で動かすときも、既定は送らずに確かめるだけ。

## 送り先

Settings → Secrets and variables → Actions に、どちらかを入れる。

- `DISCORD_RELEASE_WEBHOOK_URL`（Secret）… 知らせたいチャンネルの Webhook URL。こちらを優先
- `DISCORD_BOT_TOKEN`（Secret）… bot で送る。チャンネルは Variable `DISCORD_RELEASE_CHANNEL_ID`、無ければ既定のチャンネル

どちらも無ければ何も送らずに終わる。
