#!/usr/bin/env bash
#
# worktree を**使える状態にする**。`pnpm wt:setup [<worktree のパス>]`。冪等。
#
#   1. `pnpm install --frozen-lockfile`（重い工程の列に並ぶ。husky の prepare が .husky/_ を作る）
#   2. 本体の手元の秘密のファイル（.dev.vars など）を写す（secrets-init.sh）
#   3. git がこの worktree で コミット前のフックを見つけられるかを確かめる
#   4. 手元の D1（作業場所の中の .cloudflare/state/）へマイグレーションを全部当て、未適用が残れば失敗で終える
#      （`pnpm db:migrate:local`。マイグレーションをまだ持たない古いブランチでは飛ばす）
#   5. 型の生成物を作る（`pnpm typegen`。無いまま eslint を流すと型情報つきのルールが数十件落ちる）
#
# create.sh から呼ぶ。フックを通らずに作った worktree（手で git worktree add した）でも、これを1回流せば同じ状態になる。
# **stdout には何も出さない**（WorktreeCreate フックは stdout を worktree のパスとして読む）。経過はすべて stderr へ。
#
# 呼ぶのは本体に置いたこのスクリプト（フックは $CLAUDE_PROJECT_DIR から走る）。worktree 側のブランチが古くて
# この仕組みを持っていなくても揃えられるように、用意はこちら側の道具で行う。
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

DIR="$(cd "${1:-$PWD}" && pwd -P)"
DIR="$(git -C "$DIR" rev-parse --show-toplevel)"

say() { echo "wt:setup: $*" >&2; }

if ! wt_is_linked "$DIR"; then
  say "${DIR} は本体のクローン（worktree ではない）。本体では \`pnpm install\` だけを流す"
  exit 1
fi

say "pnpm install --frozen-lockfile（${DIR}）"
(cd "$DIR" && bash "$HERE/../with-lock.sh" pnpm install --frozen-lockfile --prefer-offline) >&2

bash "$HERE/secrets-init.sh" "$DIR" >&2

hooks=$(git -C "$DIR" rev-parse --path-format=absolute --git-path hooks)
if [ ! -x "$hooks/pre-commit" ]; then
  say "コミット前のフックが ${hooks}/pre-commit に無い（husky の prepare が走っていない）。中で \`pnpm install\` をやり直す"
  exit 1
fi

if [ -d "$DIR/migrations" ]; then
  say "手元の D1 へマイグレーションを当てる"
  (cd "$DIR" && pnpm -s db:migrate:local) >&2
fi

# 型の生成物（gitignore 済み）。commit の前の lint-staged とエディタは `pnpm lint` を通らないので、ここで揃える。
# 軽い（1〜2秒）ので列には並ばない。typegen をまだ持たない古いブランチでは飛ばす。
say "型を生成する（pnpm typegen）"
(cd "$DIR" && pnpm -s run --if-present typegen) >&2

say "できた: ${DIR}（dev サーバーは中で \`pnpm dev\`。ポートは vite が空いているものを選ぶ）"
