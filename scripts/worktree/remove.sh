#!/usr/bin/env bash
#
# タスクの worktree を**片づける**（docs/worktree.md）。
#
#   Claude Code の WorktreeRemove フック … stdin の JSON（worktree_path）を読む。
#     ExitWorktree で消すと決めたとき・セッション終了時の片づけで走る（出力も終了コードも見られない。
#     ここで消せなかったものは、後でマージ済みの片づけ prune.sh が拾う）。
#   手で片づける … `pnpm wt:rm <パス|名前>`。
#
# 何をするか:
#   1. まだ中で動いているプロセス（cwd がその中）があれば、何も消さずに理由と PID を出して終わる。
#      dev サーバーも止めない（名前一致で止めると、別の worktree や人が見ている画面まで落とす）
#   2. git worktree remove（**--force は付けない**。未コミットの変更か追跡外のファイルがあれば git が断る＝何も消さない）
#
# ブランチは消さない（push 済みの作業や PR の元なので）。node_modules と手元の D1（.cloudflare/state/）は
# worktree のディレクトリごと消える。
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

say() { echo "wt:rm: $*" >&2; }

target=""
if [ $# -gt 0 ]; then
  target="$1"
else
  [ -t 0 ] && {
    say "片づける worktree のパスか名前を渡す（例: pnpm wt:rm 13-some-task）"
    exit 2
  }
  input=$(cat)
  command -v jq >/dev/null || exit 0
  target=$(jq -r '.worktree_path // .path // empty' <<<"$input")
fi
[ -n "$target" ] || {
  say "片づける worktree のパスか名前を渡す（例: pnpm wt:rm 13-some-task）"
  exit 2
}

case "$target" in
  /* | ./* | ../*) path="$target" ;;
  *)
    if [ -d "$target" ]; then
      path="$target"
    else
      # 置き場ではなく登録から探す。
      path=$(wt_find "$target" "$PWD" 2>/dev/null || wt_find "$target" "$HERE")
      [ -n "$path" ] || path="$(wt_home "$HERE")/$target"
    fi
    ;;
esac
[ -d "$path" ] && path="$(cd "$path" && pwd -P)"
path="${path%/}"

# 判定は**渡されたパスのリポジトリ**で行う（このスクリプトの置き場ではなく）。置き場で決めると、
# worktree の中から「本体」のつもりで自分の頂点を渡したときに、登録済みの worktree として消してしまう。
main=$(wt_main_root "${path}" 2>/dev/null || wt_main_root "$HERE") || exit 1

registered=$(git -C "$main" worktree list --porcelain | sed -n 's/^worktree //p')
printf '%s\n' "$registered" | grep -qxF "$path" || {
  say "${path} は worktree として登録されていない（\`git worktree list\` で確かめる）"
  exit 1
}
[ "$path" != "$main" ] || {
  say "${path} は本体のクローンなので片づけない"
  exit 1
}

# 1. まだ中で動いているプロセスがあれば消さない。消すと動いている側はファイルを見失って黙って止まる
#    （push の中のテストが、マシン全体のロックを握ったまま止まりうる）。
if ! busy=$(wt_busy_pids "$path" "$$"); then
  say "プロセスの一覧を取得できないため ${path} を残した"
  exit 1
fi
if [ -n "$busy" ]; then
  say "${path} の中でまだプロセスが動いているので残した（PID: $(printf '%s' "$busy" | tr '\n' ' ')）。止めてからやり直す"
  exit 1
fi

# 2. worktree 本体。変更が残っていれば git が断る＝何も消さない。
if ! git -C "$main" worktree remove "$path" >&2; then
  say "${path} に未コミットの変更か追跡外のファイルがあるので残した。要らないと確かめたら人が消す"
  exit 1
fi
say "${path} を消した（ブランチは残してある）"
