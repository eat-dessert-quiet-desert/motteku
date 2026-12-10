# 何をどれで確かめるか

規約を破ったら CI の検査で落とす。ここではテストの層、品質ゲートの工程、手元での確認方法をまとめる。

## テストの層（拡張子だけで決める）

| 拡張子            | 層         | 回し方                                               | 中身                                                                 |
| ----------------- | ---------- | ---------------------------------------------------- | -------------------------------------------------------------------- |
| `*.test.ts`       | node       | `pnpm test`                                          | ロジックと走査テスト（ソースを読んで規約違反を落とすもの）           |
| `*.shell.test.ts` | shell      | `pnpm test:shell`                                    | フック・ゲートのスクリプトをシェルごと起こすもの                     |
| `*.test.tsx`      | 実ブラウザ | `pnpm test` に入る（層だけなら `pnpm test:browser`） | 部品を描いて押す（Playwright の Chromium・headless・390×844・ja-JP） |
| `*.db.test.ts`    | 実 DB      | `pnpm test` に入る（層だけなら `pnpm test:db`）      | Miniflare の D1 に `migrations/` を当てて回す（`lib/testing/d1.ts`） |

- 実 DB の層は、公式の `@cloudflare/vitest-pool-workers` が vitest 4 系だけに対応のため使わず、Miniflare（`@cloudflare/vite-plugin` と同じ版）を Node から起こす。テストファイルごとに空の D1 を作るので、ファイルどうしは干渉しない。同じファイルの中ではテストごとに新しい表を作って、その表の中だけを見る。
- node と db の層は `TZ=UTC`（本番の Workers と同じ）。実ブラウザの層は参加者と同じ `ja-JP`・`Asia/Tokyo`（`scripts/lib/browser-locale.ts`）。設定は `vitest.config.ts`。
- 実ブラウザの層は jsdom を使わない。アプリと同じ CSS（`app/globals.css`）を読み、部品は `lib/testing/render.tsx` で描く。事前バンドルは毎回作り直し、置き場は vitest のプロセスごとに分ける（`scripts/lib/browser-cache.ts`。同じ作業場所で別の vitest が起動しても足元が消えない）。毎テストの前にポインタを画面外へ退かす（`lib/testing/browser-setup.ts`）。失敗時のスクショは出さない。
- ブラウザは headless shell だけを入れる（手元は `pnpm exec playwright install --only-shell chromium`、CI は `--with-deps` を付けて `ci.yml` が入れる）。
- どの層でも走らないテストを置くと `tests/test-layers.test.ts` が落ちる。
- 走査テストのファイルの集め方は `lib/testing/sources.ts`、子プロセスの env と打ち切りは `lib/testing/child-env.ts` の1箇所に寄せる（自前で書くと走査テストが落とす）。一時の git リポジトリは `lib/testing/temp-repo.ts` で作る。
- 各走査テストには「空振りしていない」it（件数の下限と、陽性・陰性の見本）を置く。報告は `相対パス:行（理由）` の配列で、直し方は失敗の文に書く。

## 型と lint で落とす書き方

1ファイルで決まる規約は走査テストではなく、型（`tsconfig.json`）と lint（`eslint.config.mjs`）で落とす。lint の範囲と見本は `lib/eslint/` のテストが確かめる。

| 落とすもの                                                                                                                              | 置き場                                                                      | 代わりに使うもの                                                               |
| --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 添字の結果を「必ずある」と読む・`!`                                                                                                     | 全体（`noUncheckedIndexedAccess` と lint）                                  | 分割代入の既定値・`?.`・無ければ理由つきで throw                               |
| `as` で広げた `includes`                                                                                                                | 全体                                                                        | `isAllowed`（`lib/collections.ts`）                                            |
| ローカル TZ の Date の API・`toISOString().slice()`・`as DayKey`                                                                        | `app/`・`components/`・`lib/`（テストを除く）                               | `lib/time.ts`                                                                  |
| `JSON.parse`・`Array.isArray`                                                                                                           | `app/`・`components/`・`lib/`（テストを除く）                               | `lib/json.ts`                                                                  |
| `process.argv` の手書き・フラグの文字列の比較                                                                                           | `scripts/`（テストを除く）                                                  | `cliArgs()`・`parseCliArgs()`（`scripts/lib/args.ts`）                         |
| 素の `<form action>`・`<button type="submit">`・手書きの操作行・`role="dialog"`・`<h1>`〜`<h6>`・`lucide-react` の import・手書きの URL | `app/`・`components/`・`lib/`（寄せ先の部品そのものは自分の項目だけ外す）   | `components/` 直下の部品・`lib/href.ts`（`.claude/rules/ui.md`）               |
| `confirm()`・`alert()`（裸と `window.` の両方）                                                                                         | `app/`・`components/`・`lib/`                                               | 確認が要る操作が出たら ConfirmDialog を作る                                    |
| 画面から `lib/db/` の import・`.mapWith()` の無い `sql<Date>`・生の `count(`                                                            | 画面は `app/`・`components/`、SQL は `lib/`                                 | `lib/<ドメイン>/` の名前の付いた関数・drizzle の `count()`                     |
| コメント・空行を除いて 400 行を超えるファイル                                                                                           | `app/`・`components/`・`lib/`・`scripts/`・`.claude/hooks/`（テストを除く） | 意味の切れ目で割る。既存の超過だけ `lib/eslint/max-lines-ledger.ts` の天井まで |

- 厳格オプションは最初から全部入れた（入れた時点の違反は0件）。後から足すオプションで違反が出るなら、別の tsconfig で数えたファイルごとの件数を台帳にし、減る一方にする。
- 行数の台帳は増えたら落ち、減ったら「天井を下げる」「外す」と言って落ちる。割るときは1ファイル1PRで挙動を変えず、元のファイルを再輸出の入口として残す。

## 品質ゲート（`scripts/gate.sh`）

`main` 向けの PR とマージキューで、必須チェック `quality-gate` が全工程を回す。手元で同じ工程を確かめたいときは `pnpm gate` を実行する。

| レーン | 工程（直列）                          | 分けた理由                               |
| ------ | ------------------------------------- | ---------------------------------------- |
| A      | typecheck → lint → build → sheet-flow | lint は型情報つきで tsc と同じ対象を読む |
| B      | test → test:shell                     | テストの層                               |
| C      | lockfile → format:check → dup         | 誰とも競合しない                         |

- 最初に Node のメジャー版を `.nvmrc` と比べ、違えば工程を起こす前に落ちる。
- 手元ではゲート全体を、ほかの worktree の重い工程と同じ列に並ばせる（理由は `worktree.md`）。
- 先に落ちた工程で打ち切らず、落ちた工程のログだけをまとめて出す。
- 手元だけ lint と format:check に `--cache` を付ける。CI は全ファイルを見る（eslint のキャッシュは依存先の型の変化で無効にならないため）。
- テストのワーカーは手元 4 本・CI は絞らない。
- `dup` は字面の書き写しを落とす（jscpd。設定は `.jscpd.json`）。基準線のファイルは持たず、`origin/main` に既にある書き写しは通して、増えた分だけ落とす。落ちたら寄せる。理由があって残すなら `// jscpd:ignore-start` 〜 `// jscpd:ignore-end` で囲み、理由をコメントに書く。効き方は `tests/dup.shell.test.ts`、選んだ理由は [設計メモ](design-memo.md#字面の重複の検出)。
- commit の前（`.husky/pre-commit`）は lint-staged（eslint の自動修正と prettier）だけ。

## 手で流す確認

### トップの Lighthouse 計測

`pnpm build` → `pnpm start` の順でローカルビルドを開く。Chrome を入れた環境で、別のターミナルから表示されたトップの URL を渡す。

```sh
mkdir -p scratch
pnpm dlx lighthouse@13.8.0 http://localhost:4173/ --chrome-flags="--headless" --only-categories=performance,accessibility,best-practices,seo --output=html --output-path=scratch/lighthouse.html
```

ポートは起動時の表示に合わせる。モバイルのレポートは `scratch/lighthouse.html` で開ける。表の検索除外、アイコンの配信、JavaScript 無効時のトップの正規 URL は、ビルド後の通しテストが毎回確かめる。

## 決めたこと

- **型チェックには TypeScript 7、ESLint と走査テストには 6 のコンパイラ API を使う。** `pnpm typecheck` は `typescript-cli` が提供する `tsc` を呼ぶ。`import ts from "typescript"` と typescript-eslint の peer dependency は公式の互換パッケージ `@typescript/typescript6` を参照する。互換パッケージを外す条件は #9。
- **走査テストを別の層（`isolate: false`）に分けない。** 本数が少なく、分けても速くならない。数百本になって遅くなったら分ける。
- **lint-staged は `--no-stash` で回す。** 既定では退避を `git stash` に積むが、stash は全 worktree で共有している（別の場所の pop が他人の退避を当てる）。代わりに、一部だけ stage したファイルは整形の結果ごと stage される。
- **shell の層はゲートで毎回全部回す。** 本数が少なく短時間で終わる。
- **型の生成（`pnpm typegen`）は、型情報を読む工程が毎回自分で流す。** 生成物（`lib/eslint/generated-types.ts` の一覧）は gitignore 済みで、無いまま lint を流すと Workers の束縛を読む箇所が no-unsafe-\* で数十件落ちる。`pnpm typecheck` と `pnpm lint` は先に生成するので、単独で流しても順番に依らず、束縛や画面のファイルを変えた後も古い型を読まない（1回 1〜2秒）。`pnpm lint` を通らない lint-staged とエディタの分は worktree の用意で作り、eslint を直に呼んで生成物が無ければ `eslint.config.mjs` が足りないファイルを出す。

## 表の画面の表示速度

`pnpm build` の後に `pnpm vitals` で、使い捨ての表を幹事・参加の順に測る。390×844 の Chromium で CPU を4倍に減速し、各画面を新しいコンテキストで9回開く。幹事は編集を開き、参加者は引き受ける数を増やす。外部通信を遮断し、LCP・CLS・INP の取得件数、p75、範囲を表示する。回線の遅延は加えない。実端末での利用状況はこの測定の対象外。

## 表を開く Worker の CPU 時間

macOS・Linux で `pnpm build && pnpm cpu` を実行する。使い捨てのローカル D1 に1品目の表と回答を作り、同じリンク・参加者 Cookie で従来のサーバー描画と変更後の表示を交互に取得する。初回を除き各60回×3組。GET は各組の workerd の CPU 増分を件数で割る。作成・編集・回答の POST は、応答が返るまでを1送信ずつ測る。どちらもローカル D1 の処理を含む。単発の POST は OS の計測刻み（macOS では 10 ms）の影響が大きく、0 ms の表示でも処理は発生している。本番のリクエストごとの CPU 時間と上限超過件数は Workers の観測値で確認する。
