# DB（D1）とマイグレーション

持ち寄り表のデータは Cloudflare D1（SQLite）に置き、Drizzle ORM で読み書きする。仕様 db（Postgres 前提）を D1 に読み替えて取り入れた。決めた経緯は #16 の設計メモ。

## スキーマを変える手順

1. `lib/db/schema.ts` を直す。主キー・時刻・親への参照は `lib/db/columns.ts` のヘルパで書く（素で書くと `tests/db-schema.test.ts` が落とす）
2. `pnpm db:generate` で `migrations/` に SQL を足す
3. **生成された SQL を目視する**（改名が「消して足す」になっていないか、既存の行で落ちる制約を足していないか）
4. `pnpm db:migrate:local` で手元の D1 に当てる（worktree を作るときにも自動で当たる）
5. 本番へ当てるのは運営者（`cf d1 migrations apply <id>`）。エージェントは流すコマンドを示して止まる

- drizzle の migrator と `drizzle-kit push` は使わない。当てる口は `cf d1 migrations apply` の1つで、`d1_migrations` 表にファイル名で記録される
- 並行ブランチで同じ番号の migration ができたら、`main` を取り込んでから自分の migration を消し、`pnpm db:generate` をやり直す（journal と .sql の食い違いはテストが落とす）
- schema を変えて generate を忘れると、テストが「最新のスナップショットと schema に差がある」で落ちる
- 旧いコードを壊す変更（列の削除・改名・既存列への NOT NULL）は、デプロイの間に旧いコードが新しいスキーマの上で動くので段に割る。段の割り方と台帳は本番運用の前（#67）に入れる

## 書き方

| 決めたこと                                                                     | 理由                                                                                                                                                                    |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 判定は書き込みと同じ1文の `WHERE` に入れる（`lib/db/claims.ts`）               | 「残りを読む → 足りれば書く」と2文にすると、同時に引き受けた人が同じ残りを読んで両方通る（実 DB のテストで確かめた）。D1 は1文ずつ直列に流すので、1文なら割り込まれない |
| 複数の表へ書くときは `db.batch([...])` の1回                                   | D1 には対話的なトランザクション（`BEGIN`〜`COMMIT`）が無い。`batch` は全体が1トランザクションで、途中で落ちれば全部戻る                                                 |
| 一意制約に当たった例外は `isUniqueViolation()`（`lib/db/errors.ts`）で見分ける | D1 の例外はエラーコードを持たず SQLite の文言だけを持ち、drizzle はそれを `cause` に包む                                                                                |
| 時刻は UNIX ミリ秒の整数（読むと `Date`）                                      | SQLite に日時の型が無い。文字列で持つと並びと比較が書式しだいになる                                                                                                     |
| 主キーはアプリ側で採番する UUID                                                | 多数行を1文で書くとき、戻り値を待たずに子の行を組める                                                                                                                   |
| 区分値は text ＋ CHECK（`lib/db/values.ts` の `checkOf()`）                    | SQLite に enum 型が無い。許可値は `as const` の配列1つを DB とアプリが読む                                                                                              |
| モジュールの評価時に DB に触らない（`db()` を呼んだときに束縛を読む）          | ビルドとテストが束縛なしで通る                                                                                                                                          |

## 仕様 db から外したもの

D1 で当たらないもの: 対話的トランザクションと変更者の記録（DB10）、行ロック（DB11。SQLite は書き込みを直列にする）、接続・打ち切り・やり直し（DB13。束縛で呼び、接続を持たない）、migrate のロック待ちの上限（DB15）、jsonb（DB3）。

画面から DB 層を引かない（DB5）と `sql<Date>` の mapWith・生の `count(`（DB19）は lint が落とす（`lib/eslint/restricted-syntax.ts`）。直書きが0件から始めたので、天井つきの台帳は持たない。

後の issue で入れるもの: 単行取得の置き場と走査（DB4。#42）、楽観ロック・段に割るスキーマ変更・seed の形（DB9・DB16・DB20。本番運用の前の #67）。

## 手元とテストの D1

- 手元: dev サーバーと `cf d1 migrations apply --local` は、作業場所の中の `.cloudflare/state/` を共有する。置き場は `cloudflare.config.ts` の `LOCAL_D1_ID` で決まる（`cf` は宛先を id でしか受けないので、どのアカウントの資源でもない手元用の id を書いてある。本番の D1 の id は手元の `.env` に置く。`docs/deploy.md`）
- テスト: `*.db.test.ts` はテストファイルごとに Miniflare で空の D1 を起こし、`migrations/` を全部当ててから回る（`lib/testing/d1.ts`。`docs/testing.md`）
