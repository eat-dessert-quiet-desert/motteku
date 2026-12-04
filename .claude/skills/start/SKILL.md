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

- `EnterWorktree` に **`name`** を渡して作って入る。形は `<種類>-<番号>-<英小文字の短い名前>`（例 `fix-12-empty-list`）。種類は `feat`・`fix`・`chore`・`docs`・`refactor`・`test` から、コミットの中身と矛盾しないものを選ぶ。
- フックが `pnpm wt:new` と同じ `scripts/worktree/create.sh` を流し、ブランチ `<種類>/<番号>-<名前>` を `origin/main` から切って、依存・秘密のファイル・git のフックまで揃える。
- `git worktree add` で作らない（用意が走らない）。`pnpm wt:new` で先に作ってから `path` で入ることもしない（入るたびに確認が出る）。
- 同じ番号の worktree が既にあると作らずに止まる。そのときは人に聞く（引き継ぎか取り違えかは自分で決めない）。
- 「作ったが用意が途中で止まった」と出たら、原因を直して同じ `name` でもう一度入る。

以降のコマンドは、すべてこの worktree の中で流す。

## 4. 書き始める前に

- 仕様を入れる issue なら、仕様の手順0の表を見せて了承をまとめて取ってから書く。仕様と食い違う点と、GitHub 側の設定の書き込みは、その都度聞く。
- 不具合の修正なら、**直す前に**症状を再現するテストを書いて落ちることを確かめる（直した1行の写しにしかならないなら書かず、理由を PR 本文に書く）。
- 触るディレクトリの規約は `.claude/rules/` がファイルを開いた時点で載るので、先回りして読まない。理由や手順が要れば `docs/README.md` の索引から1文書だけ開く。
