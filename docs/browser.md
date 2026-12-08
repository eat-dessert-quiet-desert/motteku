# ブラウザで画面を確かめる（道具の癖と理由）

エージェントが自分の変更を実際のブラウザで開いて押す仕組み。手順は skill `verify-ui`、押す項目は PR テンプレートの「画面を変えたとき」、ここは理由と道具の癖。

## 全体

| 仕組み                                  | 置き場                                                                 | 何を防ぐか                                                         |
| --------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Playwright MCP を headless で立てる設定 | Claude Code は `pnpm mcp:setup`、Codex は `.codex/config.toml`         | ブラウザの窓が人の作業の最前面に出る（MCP の既定は headed）        |
| 言語・時刻帯の1箇所                     | `scripts/lib/playwright-mcp.json`（テストは `browser-locale.ts` 経由） | 英語のブラウザで日付の欄の書式・幅を測る                           |
| 閉じ忘れの見張り                        | Stop フック `.claude/hooks/stop/browser-left-open.ts`                  | 1つ残ると同じ作業場所の後続が `Browser is already in use` で詰まる |
| 掃除口                                  | `pnpm mcp:reap [--browsers]`（`scripts/mcp-reap.ts`）                  | 詰まったとき `pkill` で全作業場所を巻き込む                        |
| 保存まで押させる                        | Stop フック `.claude/hooks/stop/browser-unsaved.ts`                    | 確認を開いて閉じただけで「確かめた」と報告して終える               |
| PR 前に押す項目を見せる                 | 警告の段 `.claude/hooks/checks/verify-before-pr.ts`（止めない）        | `--body` で本文を渡し、テンプレートの項目を見ずに PR を作る        |
| dev サーバーの立てっぱなしの見張り      | Stop フック `.claude/hooks/stop/dev-server-left-running.ts`            | URL を渡すために立てたまま終わる                                   |
| dev サーバーを止める口                  | `pnpm dev:stop`（`scripts/dev-stop.ts`）                               | 止めるとき `pkill` で別の作業場所や人の画面を巻き込む              |
| 本番を開かせない                        | PreToolUse `.claude/hooks/checks/prod-browser.ts`                      | ログイン無しで書き込める本番の表を変える                           |
| 画像とスナップショット                  | `.gitignore`・settings の deny                                         | 画像のコミット（履歴から消せない）・文脈の食い潰し                 |

照合（ブラウザの見分け・自分の子孫か）は `scripts/lib/mcp-browser.ts` の1箇所で、見張りと掃除口が同じ関数を読む。dev サーバーの見分けは `scripts/lib/dev-server.ts` で、子孫の見分けは同じ関数を使う。

## Claude Code の設定（`pnpm mcp:setup`）

- 登録は Claude Code の user スコープ。`.mcp.json` に書かない（同名なら user スコープが勝ち、効かない設定が残る）。プラグイン版の Playwright は `enabledPlugins` で切る（二重に立つと、設定が片方にしか効かない）。
- 起動は `cd "$HOME" && exec npx @playwright/mcp@<版> --config ~/.claude/playwright-mcp.json --image-responses omit`。リポジトリの中で `npx` を叩くと devEngines（`onFail: download`）を踏む。版は両クライアントとも `package.json` の開発依存で固定する（`@latest` だとある朝から挙動が変わる）。
- 設定ファイルには足りないキーだけ足す。目で見たいときは手元の設定だけ `headless: false` にすればよく、流し直しても戻らない。
- 効くのは MCP サーバーが次に立ち上がったとき（新しいセッション）から。

## Codex の設定

- 確認する worktree を信頼済みのプロジェクトとして開く。`pnpm install --frozen-lockfile` で固定版の MCP が入り、初回は `pnpm exec playwright-mcp install-browser chromium-headless-shell` で対応するブラウザを入れる。新しいセッションで `/mcp` を開き、`playwright` の接続を確認する。
- 起動時に `scripts/lib/playwright-mcp.json` を直接読む。Claude Code の設定の初期値もこのファイルにある。`--isolated` で接続ごとに Cookie とローカルストレージが分かれ、`browser_close` でその接続の状態を破棄する。
- 閉じ忘れの Stop フックは Codex では素通りする。`pnpm mcp:reap --browsers` が探すのは永続プロファイルで、一時プロファイルは対象外。操作が失敗したときも同じセッションで `browser_close` を呼ぶ。
- 信頼済みの PreToolUse は `mcp__playwright__*` の引数を既存の本番判定に渡す。ローカルの Codex CLI で、ダミーの本番ホスト名をページ内検索の語に渡し、ツールの実行前に拒否されることを確認した。代替の Codex ブラウザはこのフックの対象外。

## Claude Code の永続プロファイルは作業場所ごと

`<OS のキャッシュ>/ms-playwright-mcp/mcp-<channel>-<作業場所のパスの sha256 先頭7桁>`（macOS は `~/Library/Caches/`）。Chrome は1プロファイル1プロセスなので、同じ作業場所で2つ目は開けない。worktree ごとにパスが違うので並行作業は噛み合うが、1つ残すとその作業場所の後続が詰まる。

- 照合はプロファイルの置き場（`/ms-playwright-mcp/mcp-`）で見て、チャンネル名で決め打ちしない。チャンネルを変えると名前の真ん中が変わり、決め打ちの照合は黙って1件も当たらなくなる（仕様の出どころで起きた）。テストの偽のブラウザは実際に付く名前で作る。
- headless のブラウザは、ツールの呼び出しが1時間無ければ MCP が自分で閉じる。並行作業には長いので、見張り（15 分）と掃除口を残す。

## 片づけ

- 閉じ忘れの多くは「閉じる番が来なかった」とき（人がツールを却下した・`navigate` が失敗した。失敗してもブラウザは開いている）。`browser_close` は権限の allow に入れ、確認で落とさない。
- Stop フックが見るのは自分の `claude` プロセスの子孫だけ。エディタ拡張では複数のセッションが拡張ホストを共有するので、`claude` そのものを境界にする。
- `pnpm mcp:reap --browsers` は、この作業場所のプロファイルのブラウザのうち、他のセッションの・30 分より前から開いているものだけを落とす。落とすのはブラウザだけで、MCP サーバーは残す（持ち主の次の呼び出しで開き直る。サーバーを落とすと持ち主のツールが死ぬ）。
- `pnpm mcp:reap` は、持ち主の `claude` がいない 24 時間より古い MCP サーバーだけを落とす。仕様は「古さ」だけで孤児とみなすが、エディタのタブとして1日以上生きているセッションもあるので、持ち主の有無も見る。

## 保存まで押させる

- 手元（localhost）の画面を触ったターンで、送る・保存に当たる操作を一度も押し切っていなければ、Stop フックが1回押し直させる。PR を作らない確認（「デバッグして」「撮って見せて」）でも効く。
- 見るのは transcript だけ（画面にもサーバーにも問い合わせない。道具の引数に要素の名前と URL が載っている）。数えるのは保存に当たる語の `browser_click` と Enter で、直後が「キャンセル」なら数えない。確認を開く押下だけを数えると「開いて閉じた」が保存に数えられるため。
- 保存に当たる語は `browser-unsaved.ts` の `SAVE_WORDS`。`SubmitButton` の文言がどれにも当たらなければテストが落ちるので、画面を足したら語を足す。
- 試したデータは `pnpm db:reset` で戻す（この作業場所の手元の D1 だけ）。押せない事情があるなら理由を報告に書けば足り、次のターンは黙る。
- PR を作るときは、画面（`app/`・`components/`。テストだけの変更は除く）を `origin/<base>` から触っていて、本文の「押した操作:」が空なら、テンプレートの「画面を変えたとき」を読んで見せる。止めずに、当たった回数を残す（警告の段。`docs/agents.md`）。

## dev サーバー

- `pnpm dev` は pnpm → `node_modules/.bin/node` の sh のシム → Node 本体 → workerd の順に立つ。シムと本体は同じ引数（`…/vite/bin/vite.js dev`）なので、親が dev サーバーでないものだけを1本と数える。起動の前後で姿は変わらない。
- Stop フックは、自分の `claude` の子孫の dev サーバーが残っていれば止める。最後に Playwright を使ってから 10 分以内なら黙り、画面の確認をしていないセッションでは残っているだけで言う（URL は文字列で渡せば足りる）。
- 残しても後続のポートは詰まらない（`vite dev` が空きを選ぶ。`docs/worktree.md`）。困るのは、workerd ごと動き続けること、`pnpm wt:rm` が worktree を消せないこと、後から立てた分が別のポートになり渡した URL が古いほうを指すこと。
- `pnpm dev:stop` は止める前に持ち主を2つ確かめる。プロセスの cwd がこの作業場所の中か（本体から見た `.claude/worktrees/` の下は別の作業場所）と、自分の `claude` の子孫か。同じ作業場所でも別のセッションや人がターミナルで立てたもの（前のセッションの残りを含む）は残し、`--all` で含める。`claude` の外（人のターミナル）からは cwd だけで決める。`--dry-run` で対象だけ見られる。
- TERM は dev サーバー自身へ送り、workerd は親に閉じさせる。5 秒で消えなければ PID で KILL する。

## 画面のサイズ

- ブラウザが開き直すと `browser_resize` の指定は消え、既定のサイズへ戻る。決まったサイズで押す・撮るときは、`innerWidth` / `innerHeight` で確かめてから。
- `browser_resize` の直後から `browser_click` がイベントを届けなくなることがあるので、resize の後は開き直す。
- 内側の要素がスクロールする画面では `fullPage` が1画面ぶんしか写らない。

## 文脈（トークン）

- スナップショット全文の `Read` は `browser_find` の約29倍。要素は `browser_find`、崩れは `browser_evaluate` の数値で見る。`.playwright-mcp/` と `screenshots/` の Read は deny（ask にすると画面の確認の間ずっと確認が出る）。
- スクショは `--image-responses omit` で会話に入れない（返るのはパスだけ）。

## 自動操作が人と同じ経路を踏めないもの

| 何が              | 起きること                                                                                               |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `<select>`        | 矢印キーで値が動かない・ネイティブのプルダウンが開かない。`selectOption` のイベントは `isTrusted: false` |
| 日付の欄          | 年・月・日の区切りにキーが届かない                                                                       |
| 日本語入力        | 入力の API では変換（composition）が起きない                                                             |
| `element.click()` | 当たり判定を飛ばすので、覆われていても押せてしまう                                                       |

テキスト欄とボタン以外で「押しても再現しない」を不具合の否定に使わない。押しても何も起きないときは開き直してから押し直す。

## 本番

- motteku の表はログインが無く、参加用・幹事用のリンクを開けば書き込める。本番のリンクを押すと実在の集まりの表が変わる。
- 判定は道具の名前でなく引数の文字列（入れ子も）で行う。`browser_evaluate` の `location.href` や `browser_network_request` からも届くため。
- 本番は `motteku.<サブドメイン>.workers.dev` と、付けたら独自ドメイン（`checks/prod-browser.ts` の一覧に足す）。プレビュー（`<別名>-motteku.…`）は通す。
- 止め方は `deny`。人が起動時に `CLAUDE_ALLOW_PROD_BROWSER=1` を付けたセッションだけ通す。仕様は人の確認（`ask`）と「最初の承認を覚える」を勧めるが、本番がまだ無く、このリポジトリのフックは `allow` を返さない作法なので、本番を見る用が出てから決め直す。
