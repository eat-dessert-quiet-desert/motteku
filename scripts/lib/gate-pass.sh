#!/usr/bin/env bash
#
# 品質ゲートを通過したコミットを worktree ごとに記録し、同じコミットの push ではフックをすぐ返す。呼ぶ側で source する。
#
# なぜ要るか（docs/worktree.md）:
#   SSH の git push は、接続を開いたまま pre-push のフックを走らせる。フックの中の順番待ちやゲートが長引くと、
#   GitHub がアイドルの接続を約6分で切り、フックは「通過」で終わるのに push は届かない。フックの中からは
#   接続が生きているかを確かめられないので、ゲートを push の手前で回せる（`pnpm gate`）ようにし、通過を記録する。
#
#   gate_pass_file            … 記録の置き場（worktree ごとの git ディレクトリ。別の worktree の通過と取り違えない）
#   gate_clean_head           … 作業ツリーが綺麗なら HEAD、汚れていれば空（＝記録しない）
#   gate_pass_record <SHA>    … 記録する（覚えるのは最後の1つだけ）
#   gate_pass_covers <入力>   … pre-push の標準入力の、送る全コミットが記録済みなら 0
#
# ゲートが検査するのは作業ツリー、push されるのはコミット。一致するのは作業ツリーが綺麗なときだけなので、
# 呼ぶ側は**開始時と終了時の両方で綺麗かつ HEAD が同じ**ときに限って記録する。

gate_pass_file() {
  git rev-parse --path-format=absolute --git-path gate-passed
}

gate_clean_head() {
  [ -z "$(git status --porcelain --untracked-files=normal 2>/dev/null)" ] || return 0
  git rev-parse --verify --quiet HEAD
}

gate_pass_record() {
  [ -n "${1:-}" ] || return 0
  printf '%s\n' "$1" >"$(gate_pass_file)"
}

# 入力の各行は `<local ref> <local sha> <remote ref> <remote sha>`。削除（local sha が 0 だけ）を含む push・
# 記録と違うコミット・空の入力は、どれも記録では通さない。
gate_pass_covers() {
  local input="$1" passed line lref lsha rref rsha seen=0
  passed=$(cat "$(gate_pass_file)" 2>/dev/null) || return 1
  [ -n "$passed" ] || return 1
  while IFS=' ' read -r lref lsha rref rsha; do
    [ -n "$lref" ] || continue
    case "$lsha" in *[!0]*) ;; *) return 1 ;; esac
    [ "$lsha" = "$passed" ] || return 1
    seen=1
  done <<<"$input"
  [ "$seen" -eq 1 ]
}
