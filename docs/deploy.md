# デプロイと、本番で確かめること

Cloudflare のアカウント・D1 の作成・デプロイは運営者（人）が行う。エージェントは手順と設定を用意して止まる（デプロイと secret は `settings.json` の ask）。
環境の定義は `cloudflare.config.ts` の1箇所にあり、ここはその使い方と、本番でしか確かめられないことの手順。

## 環境

| 環境       | 選ばれるとき                                                                                | D1                                                              | 画面の上端         |
| ---------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------ |
| local      | `pnpm dev`・`pnpm build`・`pnpm start`・mode を渡さない `cf`                                | 手元の D1（`LOCAL_D1_ID`。どのアカウントの資源でもない）        | `local` の札が出る |
| production | `pnpm run deploy`（`vinext-cloudflare deploy --env production`）と `cf … --mode production` | 手元の `.env` の `PRODUCTION_D1_ID`（無いと設定の評価で止まる） | 何も出ない         |

- 選ぶのは設定を評価するときの mode。`vite build`・`vite preview` は既定の mode が production なので、`pnpm build`・`pnpm start` は `--mode local-build` を付けている（`local` は Vite が mode 名に許さない）。CI のゲートは `.env` を持たずに `pnpm build` を流す。
- 本番の D1 の id とアカウント ID はアカウントを特定できるので、コミットせず `.env` に置く（雛形は `.env.example`）。`vinext-cloudflare deploy` と `cf` が `.env` を読む。
- 検証用の環境を足すときは、`ENVIRONMENTS` に1行足して `--env` で選ぶ。

## 最初のデプロイ

1. `.env.example` を写して `.env` を作り、`CLOUDFLARE_ACCOUNT_ID` を書く。このリポジトリで使う Cloudflare のログインを済ませておく。
2. 本番の D1 を作る: `pnpm exec cf d1 create --name motteku`。出てきた id を `.env` の `PRODUCTION_D1_ID` に書く。
3. マイグレーションを当てる: `pnpm exec cf d1 migrations apply <本番の D1 の id>`（`--local` を付けない）。
4. デプロイする: `pnpm run deploy`。アカウント ID が無い・D1 の id が無いと、出る前に止まる。
5. 下の「本番で確かめること」を流し、結果を issue に書く。

2回目からは 3 → 4。マイグレーションはデプロイの前に当てる（旧いコードと新しいスキーマが同時に動く間の扱いは #67）。

## 本番で確かめること

### Workers の CPU 時間

無料プランは1リクエストの CPU 時間が 10ms まで。超えたリクエストはエラー（1102）で落ちる。D1 の待ち時間は CPU 時間に入らない。

1. 本番の画面で、表を作る・幹事用リンクで開いて品目を足す・参加用リンクで開いて引き受ける、をそれぞれ数回ずつ行う。
2. ダッシュボードの Workers → `motteku` → Metrics で、CPU 時間の中央値と p99 を見る。
3. 判断する。
   - p99 が 10ms を十分下回る: 無料プランのまま。
   - p99 が 10ms に近い・超える: 有料プラン（Workers Paid）に上げるか、重い処理（描画・ハッシュ）を見直すかを issue で決める。上げたら `cloudflare.config.ts` の `limits.cpuMs` で上限を決められる。

### 例外の記録

- 例外は `instrumentation.ts` の `onRequestError` が1行の JSON（`"event":"request_error"`）で書き、Workers Logs に残る（`observability.enabled`）。ダッシュボードの Workers → `motteku` → Observability で `request_error` を引ける。
- 共有リンクの値は URL のパスに入る。DB にはハッシュしか置いていないので、ログにも値を残さない。記録は経路の形（`/o/[token]`）だけを書き、リクエストごとの記録（invocation logs）は切ってある。Observability の一覧に `/o/` の後ろの値が出ていないことを確かめる。

### 本番の秘密

- いまは secret が1つも無い。足すときは `cf workers secrets update`（ask）で入れる。Cloudflare は入れた値を API でもダッシュボードでも返さない（`cf workers secrets get` が返すのは名前と種類だけ）ので、本番の値をエージェントが読む口は無い。
- 手元の秘密のファイル（`.env*`・`.dev.vars*`）は `settings.json` の `Read` の deny とフック（`.claude/hooks/checks/secret-files.ts`）で読めない。

### 環境の名前

- 本番の画面の上端に札が出ていないこと、手元（`pnpm dev`）では `local` の札が出ることを確かめる。
