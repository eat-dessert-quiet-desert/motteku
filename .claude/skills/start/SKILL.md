---
name: start
description: issue に着手するときの台本。「#<番号> に着手して」「この issue をやって」と頼まれたら最初に使う。重複の検索から、worktree を作って入るところまで
argument-hint: <issue 番号>
---

**決定はこの台本が持たない。** 決定は `CLAUDE.md` の「進め方」「ブランチと PR」にあり、ここはコマンドの叩き方と止まる場所だけ。
PR を出すところからは skill `pr`。

**番号**: `$ARGUMENTS`。空なら依頼の文面から取り、それでも無ければ聞く（推測で進めない）。以下 `<番号>` はこれを指す。

## 1. issue を読む

```bash
gh issue view <番号> --json title,body,state,labels,comments
```

閉じている issue なら、着手してよいか聞いて止まる。

## 2. 同じ症状の issue と PR を探す

issue の症状を表す語を2〜3個選び、それぞれで引く。

```bash
gh issue list --search "<語>" --state all --limit 20
gh pr list --search "<語>" --state all --limit 20
```

同じことを直している issue や PR が見つかったら、番号を添えて止まる（並行作業で二重に直さないため）。

## 3. worktree を作って入る

本体のクローンではブランチを切り替えない（フックが止める）。タスクごとに `.claude/worktrees/` の下へ作る。

- 名前は `<番号>-<英小文字の短い名前>`、ブランチは `<種類>/<番号>-<短い名前>`。種類は `feat`・`fix`・`chore`・`docs`・`refactor`・`test` から、コミットの中身と矛盾しないものを選ぶ。
- `git worktree list` で、同じ番号の worktree が既にあれば作らずに止まり、人に聞く（引き継ぎか取り違えかは自分で決めない）。

```bash
git fetch origin
git worktree add .claude/worktrees/<番号>-<名前> -b <種類>/<番号>-<名前> --no-track origin/main
cd .claude/worktrees/<番号>-<名前> && pnpm install --frozen-lockfile
```

以降のコマンドは、すべてこの worktree の中で流す。

## 4. 書き始める前に

- 仕様を入れる issue なら、仕様の手順0の表を見せて了承をまとめて取ってから書く。仕様と食い違う点と、GitHub 側の設定の書き込みは、その都度聞く。
- 不具合の修正なら、**直す前に**症状を再現するテストを書いて落ちることを確かめる（直した1行の写しにしかならないなら書かず、理由を PR 本文に書く）。
- 触るディレクトリの規約は `.claude/rules/` がファイルを開いた時点で載るので、先回りして読まない。理由や手順が要れば `docs/README.md` の索引から1文書だけ開く。
