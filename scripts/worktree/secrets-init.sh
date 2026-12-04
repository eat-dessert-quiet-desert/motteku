#!/usr/bin/env bash
#
# 本体の手元の秘密のファイル（.dev.vars* と .env*。雛形の *.example は除く）を worktree へ写す。
# `bash scripts/worktree/secrets-init.sh <worktree のパス>`。**写すだけで、中身を読まず・出さない。**
#
# なぜスクリプトが要るか:
#   秘密のファイルはエージェントから読めないようにしてある（settings.json の deny と
#   .claude/hooks/checks/secret-files.ts）。**読み取りを塞ぐと書き込みも塞がる**ので、エージェントは
#   worktree に写せない。無いまま dev サーバーを立てると、秘密の値が無い状態で動く。この1本だけを通り道にする。
#
# 安全の決まり:
#   1. 値を出力しない。出すのはファイル名だけ
#   2. worktree に既にあるファイルは上書きしない（その worktree で書き換えたものかもしれない）
#   3. worktree ごとに差し替える値は無い（ポートは vite が選び、手元の D1 は作業場所の中に分かれる）ので、そのまま写す
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

say() { echo "secrets:init: $*" >&2; }

ROOT=$(cd "${1:-$PWD}" && pwd -P) || exit 2
wt_is_linked "$ROOT" || {
  say "${ROOT} は本体のクローン。本体の秘密のファイルは人が用意する"
  exit 1
}
main=$(wt_main_root "$ROOT") || exit 1

copied=""
kept=""
while IFS= read -r name; do
  [ -n "$name" ] || continue
  if [ -e "$ROOT/$name" ]; then
    kept="$kept $name"
    continue
  fi
  cp -p "$main/$name" "$ROOT/$name" || exit 1
  copied="$copied $name"
done <<<"$(wt_secret_names "$main")"

[ -z "$copied" ] || say "本体から写した:${copied}"
[ -z "$kept" ] || say "もうあるので触らなかった:${kept}"
[ -n "$copied$kept" ] || say "本体に秘密のファイルが無いので、何もしなかった"
exit 0
