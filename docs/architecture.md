# 置き場と、入れないと決めた機能

ファイルの置き場（層の地図・ドメインの割り方）、同じ判断を決める1箇所、入れないと決めた機能を1枚にまとめた。置き場のルールはテストで落とす形にしてあり、テストの定数が正、ここはその写し。

## 層の地図

上の層は下の層を読める。下の層から上の層への import は `tests/layers.test.ts` が落とす。同じ層の中は読んでよい（循環は `tests/import-cycles.test.ts` が落とす）。

| 層           | 置き場                                                                                                    | 中身                                                                    |
| ------------ | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 道具         | `scripts/`・`tests/`・`lib/testing/`・`lib/eslint/`・`.claude/hooks/`・根の `*.config.ts`・テストファイル | 開発の道具。アプリからは読まない                                        |
| 入口         | `app/`・`proxy.ts`・`instrumentation.ts`・`worker/`                                                       | ルーティングだけ。中身は下の層に置く                                    |
| 部品         | `components/`                                                                                             | 直下はドメインを持たない部品、`components/<名前>/` はそのドメインの部品 |
| ドメイン     | `lib/<名前>/`（下の3つ以外）                                                                              | 読み取り（`queries.ts`）・書き込み（`actions.ts`）・純粋なロジック      |
| 横断の仕組み | `lib/db/`・`lib/access/`・`lib/copy/`                                                                     | 各ドメインから使う仕組み                                                |
| 土台         | `lib/*.ts`（直下の1ファイル）                                                                             | 暦日などの道具。`lib/` の他を読まない。DB にも React にも依存しない     |

- 地図に無い置き場（根の `server.ts` など）にファイルを作るとテストが落ちる。置き場を足すときは、テストの地図とこの表を一緒に直す。
- 仕様にある「画面向けの束ね（`lib/views/`）」と「汎用の道具」の層は、まだ持たない。画面をまたいで同じ組み立てが3箇所に出てきたら足す。

## ディレクトリの割り方

`tests/module-layout.test.ts` が落とす。

- `components/` と `lib/` はドメインで割る。`components/<名前>/` は `lib/<名前>/` があるものに限る。例外はテストの許可リストに理由をつけて足す。
- `utils/`・`helpers/`・`common/`・`shared/` のような分類名のディレクトリを作らない。広い名前のディレクトリには「とりあえずそこへ」が集まる。例外は `scripts/lib/`（スクリプトから import する判定の純粋関数）だけ。
- `components/` と `lib/` を呼び名（幹事・参加者・運営者）で割らない。幹事の画面と参加者の画面で同じ品目の行を別々に作ると、片方だけ直す漏れが出る。

## 同じ判断を1箇所で決める

方針を変えるときの直し漏れを防ぐため。まだ共通の形が見えないうちは2箇所までにとどめ、3箇所目が出たら必ず括り出す。寄せ先の名前は `CLAUDE.md` にも書いてある。

| 判断                                                     | 寄せ先                                                                                                                                 | 状態                     |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 幹事と参加者のどちらとして通すか（リンクの値で決める）   | 値の形の検査とハッシュは `lib/access/`（`participant-lookup.ts`・`sheet-lookup.ts`）。照合の SQL は表の下の注                          | ある                     |
| ページと書き込みの入口、止まる理由、書き込みの結果の型   | 入口は `lib/sheets/`（`*-page.ts`・`submissions.ts`・`submit-edits.ts`）。結果の型は `lib/access/action-state.ts`                      | ある                     |
| 区分値の許可値                                           | `lib/db/values.ts`（判定は型ガード `isAllowed`）                                                                                       | ある                     |
| リンクの値（推測できない値）の生成とハッシュ             | `lib/access/link-token.ts`                                                                                                             | ある                     |
| 参加者の値を持たせる Cookie（名前・範囲・期限）          | `lib/access/participant-key.ts`（読むのは `worker/sheet-screen.ts` と、サーバー描画の `lib/sheets/participant-page.ts`・`actions.ts`） | ある                     |
| DB への接続                                              | `lib/db/`（`docs/db.md`）                                                                                                              | ある                     |
| 画面が古いことの検知（楽観ロックの版を進める）           | `lib/db/revision.ts` の `saveIfUnchanged`（外での UPDATE は `tests/db-writes.test.ts`）                                                | ある                     |
| 1行だけを取る読み取り                                    | `lib/<ドメイン>/queries.ts` の名前つきの関数（置き場と1行に決まる条件は `tests/db-single-row.test.ts`）                                | ある                     |
| 暦日の切り方（タイムゾーン）                             | `lib/time.ts`                                                                                                                          | ある                     |
| 画面をまたぐ文言                                         | `lib/copy/`                                                                                                                            | ある                     |
| 画面の部品（フォーム・送信・見出し・アイコン）           | `components/` の直下（`.claude/rules/ui.md`）                                                                                          | ある。確認は使う段で作る |
| 画面の URL                                               | `lib/href.ts`                                                                                                                          | ある                     |
| 応答のヘッダ（セキュリティ・キャッシュ・検索に載せるか） | `next.config.ts` の `headers()`（どのパスに何が付くかは `tests/security-headers.test.ts`）                                             | ある                     |
| 画面の CSP（nonce・Report-Only か止める側か）            | `lib/csp/policy.ts`（付けるのは `proxy.ts`。報告の受け口は `lib/csp/`）                                                                | ある                     |
| 検索と共有のプレビュー（title・description・OGP）        | `lib/copy/site.ts`（全ページ共通。表のページはメタデータを書かない。`tests/share-preview.test.ts`）                                    | ある                     |
| アクセス解析のビーコンを置く範囲                         | `app/(site)/layout.tsx` だけ（ルートレイアウトを `(site)`・`(sheets)` に分ける理由は `docs/deploy.md`）                                | ある                     |
| 環境の定義（Workers と D1 の束縛・環境の一覧と選び方）   | `cloudflare.config.ts`（`ENVIRONMENTS`。使い方は `docs/deploy.md`）                                                                    | ある                     |
| 例外の記録                                               | `instrumentation.ts` の `onRequestError` → `lib/access/request-error.ts`                                                               | ある                     |
| JSON の読み取り（`any` に落とさない）                    | `lib/json.ts`                                                                                                                          | ある                     |
| フォームの値の読み取り（上限・NUL の除去）               | `lib/forms.ts`                                                                                                                         | ある                     |
| スクリプトの引数                                         | `scripts/lib/args.ts`                                                                                                                  | ある                     |
| 外部のサービスを呼ぶ口                                   | 呼ぶものが無い                                                                                                                         | 呼ぶ段で issue を立てる  |
| 走査テストのファイルの集め方・import の読み方            | `lib/testing/sources.ts`・`lib/testing/ts-project.ts`                                                                                  | ある                     |
| 子プロセスの env と打ち切り                              | `lib/testing/child-env.ts`                                                                                                             | ある                     |

照合の SQL は、画面を開くときは表示データと1回で読むため `lib/sheets/queries.ts`（`organizerViewByHash`・`participantViewByToken`）、書き込みの前は `lib/access/queries.ts` に置く（#122 の CPU 削減で読み取りを1回にまとめた）。参加者の決め方（同じ表の参加者で、鍵のハッシュが一致する1人）はこの2か所にあり、`lib/sheets/sheets.db.test.ts` が同じ答えになることを突き合わせる。3か所目が要るときは括り出す。

## 入れないと決めた機能

| 入れないもの                           | 理由                                                                                                                                                                                                                                                                       | 見直す条件                                                           |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Cache Components（`"use cache"`・PPR） | 表は参加者が引き受けるたびに残りの数が変わり、古い数を見せると二重に引き受けが起きる。既定どおり毎回動的に描く方が事故が無い。vinext 側の対応も一部だけ                                                                                                                    | 測って遅い画面が出て、vinext が `cacheComponents` に対応しきったとき |
| React Compiler                         | vinext では `vinext({ react: { compiler: true } })` と `oxc-transform-react` で入るが、`vitest.config.ts` は `vite.config.ts` を読まないので、テストが本番と別の変換で走る（モックの差し替えで壊れても気付けない）。画面が小さく、再描画で重い所も無いので得るものが小さい | 測って再描画の重い画面が出て、テストも本番と同じ変換を通せるとき     |
| `src/` ディレクトリ                    | 移しても利点が無い。vinext の雛形も根の直下に置く                                                                                                                                                                                                                          | 見直さない                                                           |
| proxy（middleware）での認可            | ログインが無く、幹事か参加者かはリンクの値で決まる。判定はページと書き込みの入口（`lib/sheets/` が `lib/access/` の検査を通して行う）で行い、proxy に置くと入口との二重持ちになる                                                                                          | ログインを入れるとき（仕様 `auth-security` の段で決め直す）          |
| 幹事用リンクの再発行                   | ログインもメールも無く、本人を確かめる手段が無い。再発行の口は「幹事用リンクを持たない人が幹事になれる口」になる。失くしたら表を作り直してもらう                                                                                                                           | ログインかメールの確認を入れるとき                                   |

## vinext が対応していないもの

Next.js の API を使う前に `node_modules/vinext/README.md` の対応表を確かめる（学習データの Next.js と挙動が違うことがある）。この表に効くものを抜き出した。

| 機能                                      | vinext での扱い                                                 | ここでの扱い                                                                                                                               |
| ----------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `cacheComponents`                         | 一部だけ（キャッシュの設定・タグ・部分的な殻が Next.js と違う） | 入れない（上の表）                                                                                                                         |
| `typedRoutes`                             | `PageProps`・`LayoutProps` は作られるが、Link の型は作られない  | 入れて `PageProps` で受ける（`vinext typegen` は `pnpm typecheck` が回す）。href は `lib/href.ts` の関数だけで作り、手書きは lint が落とす |
| `next/image`・`next/font`                 | ビルド時の最適化・自前配信が無い（実行時に読む）                | 画像とフォントを足すときに確かめる                                                                                                         |
| `reactStrictMode`                         | App Router では StrictMode で包まれない                         | 副作用の二重実行での検出に頼らない                                                                                                         |
| `next-auth`・`@auth/nextjs`               | 動かない                                                        | 使わない（ログインが要るなら better-auth を比べる）                                                                                        |
| `next.config` の `cacheHandler`           | 無視される（`vinext({ cache })` で設定する）                    | キャッシュを足すときに確かめる                                                                                                             |
| `preferredRegion`・`runtime` での置き場所 | 無視される                                                      | 使わない                                                                                                                                   |
