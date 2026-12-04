#!/usr/bin/env bash
#
# マシンを食う工程を、品質ゲートと同じ列（scripts/lib/single-run.sh の $SINGLE_RUN_HEAVY）に並ばせる薄いラッパー。
#
#   bash scripts/with-lock.sh <コマンド…>
#
# package.json の build・typecheck・lint・format:check と、worktree を作るときの install をこれで包む
# （呼ぶ人の引数は後ろにそのまま付く）。vitest は包まない（vitest 自身が scripts/lib/heavy-lock.ts で並ぶ）。
#
# 並ばせないもの: 常駐するもの（`pnpm dev`・vitest の watch。持ったまま離さず、他の worktree の push が全部止まる）と、
# commit の前の lint-staged（commit する数ファイルだけ。commit のたびにゲートの後ろで待たせない）。
# 1本ずつは軽い単発（型検査・lint）も並ばせるのは、ゲート1本でほぼ埋まっているマシンでは、その積み重ねで
# スワップに入ってゲートが遅くなる・落ちるため（docs/worktree.md）。
set -uo pipefail

. "$(dirname "$0")/lib/single-run.sh"

if [ "$#" -eq 0 ]; then
  echo "使い方: bash scripts/with-lock.sh <コマンド…>" >&2
  exit 2
fi

# CI は1ジョブでマシンを専有するので並ぶ相手がいない。置き去りのロックで止まる事故だけが残るため素通りさせる。
if [ -n "${CI:-}" ]; then
  "$@"
  exit $?
fi

single_run_lock "$SINGLE_RUN_HEAVY" >&2
if [ "$SINGLE_RUN_WAITED" -gt 0 ]; then
  printf '  順番待ち %d秒 のあと実行: %s\n' "$SINGLE_RUN_WAITED" "$*" >&2
fi

rc=0
"$@" || rc=$?
exit $rc
