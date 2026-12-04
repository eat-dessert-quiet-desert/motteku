---
name: pr
description: PR を出すときの台本。実装を終えて「PR を出して」と頼まれたら、または自分で PR を作る前に必ず使う。品質ゲート → push → PR → CI → issue へのコメントまで。マージは人
argument-hint: <issue 番号（省略時はブランチ名から取る）>
---

**決定はこの台本が持たない。** 決定は `CLAUDE.md` の「ブランチと PR」にあり、ここはコマンドの叩き方と止まる場所だけ。着手は skill `start`。

## 1. 番号を決める

`$ARGUMENTS`、空ならブランチ名（`<種類>/<番号>-…`）から取る。取れなければ聞く。

## 2. 差分を確かめる

```bash
git fetch origin
git diff --stat origin/main...HEAD
```

関係の無い差分（別の issue の変更・スクショ・一時生成物）が混ざっていたら止まる。スクショ（画像）はコミットしない。

## 3. ゲートを回してから push する

最新の `main` と食い違っていれば、先に `git rebase origin/main` する。未コミットの変更を残さない。

```bash
pnpm gate
git push -u origin HEAD
git ls-remote origin "refs/heads/$(git branch --show-current)"   # HEAD と同じ SHA か
```

`pnpm gate` は通過したコミットを記録し、push 前のフックはそれを見てすぐ返す（フックの中で長く待つと SSH が切られ、push が届かないため）。
ゲートが落ちたら、出たログを読んで直し、コミットしてから回し直す。push のフックで落ちて「もう一度 push すれば記録ですぐ通る」と出たら、そのまま push し直す。
`ls-remote` の SHA が `git rev-parse HEAD` と違えば、push が届いていない。push し直す。

## 4. PR を作る

```bash
gh pr create --base main --title "<日本語の要約>" --body-file <一時ファイル>
```

本文は `.github/pull_request_template.md` の節をそのまま使う。

- 「何を直したか」: 変更の概要と `Closes #<番号>`。ついでに直したものがあれば1行
- 「確かめたこと」: 回したコマンドと、押した操作
- 「確かめていないこと」: 空欄にしない（無ければ「なし」）
- 「画面を変えたとき」: 画面を触っていなければ節ごと消す。触っていれば今その場で押してからチェックする

一時ファイルは `scratch/` に置く。

## 5. CI を待つ

```bash
gh pr checks <PR 番号> --watch
```

`quality-gate` が落ちたら、ログ（`gh run view <run id> --log-failed`）を読んで直し、push し直す。

## 6. issue にコメントする

```bash
gh issue comment <番号> --body-file <一時ファイル>
```

書くのは変更の概要・PR のリンク・ついでに直したもの。

## 7. ここで止まる

マージはしない（フックと settings の deny で塞いである）。
「**ここで止まります。<PR の URL> のレビューとマージ（Squash and merge）をお願いします。**」と書いて終える。

マージされた worktree とブランチは、本体のクローンでの `git pull` の後と、次の `EnterWorktree` の前に自動で片づく（`pnpm wt:prune`）。
自分で片づけるなら `pnpm wt:rm <名前>`。未コミットの変更やプロセスが残っていて消せなければ、理由を書いて残す。
