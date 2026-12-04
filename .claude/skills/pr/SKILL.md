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

## 3. 足した処理を点検する

差分で新しく足したトップレベルの関数・コンポーネント・フックを書き出す。

```bash
git diff origin/main...HEAD -U0 -- '*.ts' '*.tsx' | grep -E '^\+(export )?(async )?(function|const|class) '
```

それぞれ、既存に似たものが無いか（名前だけでなく中身の形と中で呼ぶ API で grep）・台帳（`docs/selection.md`）・標準機能・既存の依存で済まないか・差分の中で2回書いていないか・設計メモからずれていないかを確かめる。
`lib/` 直下か `components/` 直下にドメインを読まない新しい関数が出たときだけ、比べる先と観点を渡して別の文脈に見させる（skill `delegate`。自分の結論は渡さない）。観点と費用は `docs/design-memo.md`。
調べて結論を出した分野は、台帳に1行足す。

## 4. ゲートを回してから push する

最新の `main` と食い違っていれば、先に `git rebase origin/main` する。未コミットの変更を残さない。

```bash
pnpm gate
git push -u origin HEAD
git ls-remote origin "refs/heads/$(git branch --show-current)"   # HEAD と同じ SHA か
```

`pnpm gate` は通過したコミットを記録し、push 前のフックはそれを見てすぐ返す（フックの中で長く待つと SSH が切られ、push が届かないため）。
ゲートが落ちたら、出たログを読んで直し、コミットしてから回し直す。push のフックで落ちて「もう一度 push すれば記録ですぐ通る」と出たら、そのまま push し直す。
`ls-remote` の SHA が `git rev-parse HEAD` と違えば、push が届いていない。push し直す。

## 5. PR を作る

```bash
gh pr create --base main --title "<日本語の要約>" --body-file <一時ファイル>
```

本文は `.github/pull_request_template.md` の節をそのまま使い、節の外に書き足さない。全体で 1,500 字まで（超えるとフックが止める）。

- 「何を直したか」: 変更の概要を2〜3行と `Closes #<番号>`（閉じない PR は `Refs #<番号>`。無いとフックが止める）。ついでに直したものがあれば1行。ファイルごとの変更・決めたことと外したこと（設計メモへ）・仕様の番号は書かない
- 「設計メモ」: issue の設計メモのコメントの URL（`#issuecomment-` を含む）。書かない変更なら「対象外」。重い判断を含むのにリンクが無いと、フックが `gh pr create` を止める
- 「新しく足した処理」: 3の結果を1行（「なし」も書く）
- 「確かめたこと」: 回したコマンドと、押した操作
- 「確かめていないこと」: 空欄にしない（無ければ「なし」）
- 「画面を変えたとき」: 画面を触っていなければ節ごと消す。触っていれば今その場で押してからチェックする

一時ファイルは `scratch/` に置く。

## 6. CI を待つ

```bash
gh pr checks <PR 番号> --watch
```

`quality-gate` が落ちたら、ログ（`gh run view <run id> --log-failed`）を読んで直し、push し直す。

全部が終わったら、ボット（CodeQL など）の指摘と衝突を読む。CodeQL は指摘があってもチェックを pass にする。

```bash
gh api "repos/:owner/:repo/code-scanning/alerts?ref=refs/pull/<PR 番号>/head&state=open" --jq '.[] | "\(.rule.id) \(.most_recent_instance.location.path):\(.most_recent_instance.location.start_line)"'
gh api repos/:owner/:repo/pulls/<PR 番号>/comments --jq '.[] | "\(.user.login) \(.path):\(.line) \(.body)"'
gh pr view <PR 番号> --json mergeable --jq .mergeable
```

空・`MERGEABLE` なら次へ（`UNKNOWN` なら数秒おいて引き直す）。指摘は直すか、直さない理由を PR にコメントする。`CONFLICTING` なら `git rebase origin/main` して手順4から。直して push したら、この手順6をやり直す。

## 7. issue にコメントする

```bash
gh issue comment <番号> --body-file <一時ファイル>
```

書くのは変更の概要・PR のリンク・ついでに直したもの。

## 8. ここで止まる

マージはしない（フックと settings の deny で塞いである）。
人はこの報告でマージを決める。PR 本文の「何を直したか」と「確かめていないこと」を同じ文で載せ、別に書き直さない。
最後に「**ここで止まります。<PR の URL> のレビューとマージ（Squash and merge）をお願いします。**」と書いて終える。

マージされた worktree とブランチは、本体のクローンでの `git pull` の後と、次の `EnterWorktree` の前に自動で片づく（`pnpm wt:prune`）。
自分で片づけるなら `pnpm wt:rm <名前>`。未コミットの変更やプロセスが残っていて消せなければ、理由を書いて残す。
