---
name: verify-ui
description: 画面をブラウザ（Playwright MCP）で開いて確かめる・撮るときの台本。「画面で確認して」「デバッグして」「スクショを見せて」「localhost の URL をください」と言われたとき、PR 前に画面を押すときに使う
---

**決定はこの台本が持たない。** 押す項目は `.github/pull_request_template.md` の「画面を変えたとき」、道具の癖と理由は `docs/browser.md`。ここは順番と、やってはならないことだけ。

## 0. 道具

Claude Code で `mcp__playwright__*` が無い・ブラウザの窓が出てくるなら、`pnpm mcp:setup --dry-run` の出力を人に見せ、了承を取ってから `pnpm mcp:setup`（`~/.claude/` を書く）。効くのは新しいセッションから。Codex の導入は [ブラウザ確認の手引き](../../../docs/browser.md#codex-の設定)。

## 1. 確認先を開く

本番確認を頼まれたら、そのセッションで本番を開く。書き込みも頼まれたときは、指定された検証用の表と操作に限る。幹事と参加者を試すときは独立したブラウザコンテキストを使う。本番ホスト名・幹事用リンク・参加用リンクは公開コメントに載せない。

プレビューを指定されたらその URL を開く。手元で確かめるときは次の順でサーバーを立てる。

- `pnpm dev` を `run_in_background: true` で立てる。ポートは vite が空きを選ぶので、出力の URL を読む。
- 開くのは出力どおりの `http://localhost:<port>`（`127.0.0.1` に書き換えない）。
- 掴んだサーバーが自分のものか確かめる: `lsof -nP -iTCP:<port> -sTCP:LISTEN` の PID で `lsof -a -p <PID> -d cwd` が自分の worktree。

## 2. スマホの幅にする

1. `browser_resize` で 390×844
2. `browser_navigate` で開き直す（resize の直後はクリックが届かないことがある）
3. `browser_evaluate` で `[innerWidth, innerHeight]` が `[390, 844]` か確かめてから押す・撮る

ブラウザが開き直すと既定のサイズへ戻るので、開き直したら1からやり直す。縦の短い画面は 390×600 で同じ手順。

## 3. 押す

- 要素は `browser_find` で探す。スナップショット（`.playwright-mcp/`）を丸ごと `Read` しない（deny 済み）。
- 崩れは画像でなく `browser_evaluate` の数値で見る（`scrollWidth > clientWidth`・`getBoundingClientRect()`）。
- 手元の画面変更は、テンプレートの項目を送るところまで押す（確認を開いて閉じただけは押したに数えない。Stop フックが1回押し直させる）。`pnpm db:reset` で戻せるのは手元の検証データだけ。
- 押せなかったものは理由を報告と、PR の「確かめていないこと」に書く。押したものは PR の「押した操作:」に1行書く。
- 押しても何も起きないとき、不具合と書く前に `browser_close` → `browser_navigate` で開き直して押し直す。
- `<select>`・日付の欄・日本語入力は、自動操作では人と同じ経路を踏めない。「再現しない」を否定の根拠にしない。`browser_evaluate` の `element.click()` で押せるかを確かめない（覆われていても押せてしまう）。

## 4. 撮るなら

- `filename` は worktree の `screenshots/<issue番号>/` の絶対パスで渡し、撮ったら `ls` で置き場を確かめる（gitignore 済み）。
- **画像はコミットしない**（履歴から消せない）。撮った画像を `Read` で見返さない（deny 済み）。
- issue・PR では画面を文章で説明する（どの画面で何を押すと何がどう変わるか）。

## 5. 片づける（自分の分だけ）

1. `browser_close`。`navigate` が失敗してもブラウザは開いているので閉じる（残すと同じ作業場所の後続が `Browser is already in use` で詰まる。Stop フックも拾う）。
2. 立てた dev サーバーを `pnpm dev:stop` で止める。URL は文字列で渡せば足り、立てたままにしない（Stop フックも拾う）。
3. `pkill` / `killall` は使わない。`Browser is already in use` で詰まったら `pnpm mcp:reap --browsers`。
