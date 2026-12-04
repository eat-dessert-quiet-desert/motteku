#!/usr/bin/env bash
#
# タスクごとの git worktree で、**名前から決まるもの**を1箇所で決める共通部分（docs/worktree.md）。
#
# 作る側（create.sh / setup.sh / secrets-init.sh）と消す側（remove.sh / prune.sh）が同じ名前から
# 同じ置き場・ブランチを導けないと、消し漏れか、他人の worktree を消すことになる。
#
#   wt_main_root [<作業ツリー>]   … 本体のクローン（.git を持つ方）。worktree の中からでも辿れる
#   wt_home [<作業ツリー>]        … worktree の置き場（本体の .claude/worktrees/）
#   wt_find <名前> [<作業ツリー>] … 登録済みの worktree のうち、ディレクトリ名がそれのもののパス
#   wt_is_linked <作業ツリー>     … それが（本体ではなく）追加の worktree なら 0
#   wt_parse_name <名前>          … `種類|番号|slug|ディレクトリ名`
#   wt_busy_pids <パス> [<除くPID>] … cwd がその中にあるプロセスの PID（1行1つ）
#   wt_secret_names <ディレクトリ>  … そのディレクトリにある手元の秘密のファイルの名前（1行1つ）
#
# 名前から決めないもの（決めなくても分かれるもの）:
#   - 手元の D1 … Cloudflare の Vite プラグインが作業場所の中の .cloudflare/state/ に置く（既定値）。
#     worktree ごとに最初から分かれ、worktree を消せば一緒に消える。vite.config.ts で置き場を外へ向けない
#   - dev サーバーのポート … vite が空いているものを自分で選ぶ
#
# 置き場は Claude Code の既定と同じ `<本体>/.claude/worktrees/`。.gitignore に書き、道具ごとの除外は
# tests/quality-gate-ignores.test.ts が見張る。
# macOS の /bin/bash（3.2）で動くように書く（連想配列・空配列の展開を使わない）。

# ブランチの種類（CLAUDE.md「ブランチと PR」）。
WT_KINDS="feat fix chore docs refactor test"
# 新しいブランチの向け先（GitHub Flow なので常にこれ）。
WT_BASE_BRANCH="main"

wt_main_root() {
  local dir="${1:-$PWD}" common
  common=$(git -C "$dir" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 1
  dirname "$common"
}

wt_home() {
  local main
  main=$(wt_main_root "${1:-$PWD}") || return 1
  printf '%s' "$main/.claude/worktrees"
}

# 置き場ではなく登録（git worktree list）から探す。置き場の外に作られたものも名前で片づけられる。
wt_find() {
  local name="$1" main
  main=$(wt_main_root "${2:-$PWD}") || return 1
  git -C "$main" worktree list --porcelain | sed -n 's/^worktree //p' |
    awk -v n="/$name" -v m="$main" '$0 != m && substr($0, length($0) - length(n) + 1) == n { print; exit }'
}

wt_is_linked() {
  local dir="${1:-$PWD}" gitdir common
  gitdir=$(git -C "$dir" rev-parse --path-format=absolute --git-dir 2>/dev/null) || return 1
  common=$(git -C "$dir" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 1
  [ "$gitdir" != "$common" ]
}

wt_is_kind() {
  case " $WT_KINDS " in *" $1 "*) return 0 ;; esac
  return 1
}

# 名前の形（EnterWorktree の name / `pnpm wt:new` の引数）と、返す `種類|番号|slug|ディレクトリ名`:
#   chore-13-worktree / chore/13-worktree → chore|13|worktree|13-worktree（新しく作るか、既にあれば入り直す）
#   13 / chore-13                         → |13||13（既にある */13-* のブランチへ入り直す）
#   13-worktree                           → ?|13|worktree|13-worktree（種類が無い。create.sh が止める）
#   それ以外（サブエージェントの自動名）  → wt|||<名前>（ブランチは wt/<名前>）
# 種類に既定値を置かないのは、種類はコミットの中身で決まり、push した後のブランチ名は直しにくいため。
wt_parse_name() {
  local raw="${1#/}" kind="" rest number slug
  local head="${raw%%[-/]*}"
  if [ "$head" != "$raw" ] && wt_is_kind "$head"; then
    kind=$head
    rest=${raw#"$head"?}
  else
    rest=$raw
  fi
  number=${rest%%-*}
  case "$number" in
    '' | *[!0-9]*)
      printf 'wt|||%s\n' "$(printf '%s' "$raw" | tr -c 'A-Za-z0-9._-' '-')"
      return 0
      ;;
  esac
  slug=""
  [ "$rest" = "$number" ] || slug=$(printf '%s' "${rest#*-}" | tr -c 'A-Za-z0-9._-' '-')
  if [ -z "$slug" ]; then
    printf '|%s||%s\n' "$number" "$number"
    return 0
  fi
  printf '%s|%s|%s|%s\n' "${kind:-?}" "$number" "$slug" "$number-$slug"
}

# cwd がその worktree の中にあるプロセス（テストの実行中・push の品質ゲート・dev サーバー・開いたままの
# セッションやターミナル）。消す側はこれが空でなければ消さない。
wt_busy_pids() {
  local path="$1" me="${2:-$$}"
  lsof -nP -d cwd -Fpn 2>/dev/null | awk -v p="$path" -v me="$me" '
    /^p/ { pid = substr($0, 2) }
    /^n/ { n = substr($0, 2); if ((n == p || index(n, p "/") == 1) && pid != me) print pid }' | sort -u
}

# 手元の秘密のファイル（Workers の .dev.vars* と .env*。雛形の *.example は除く）。
# 名前の決まりは .claude/hooks/checks/secret-files.ts と同じ。中身は見ない。
wt_secret_names() {
  local dir="$1" f name
  for f in "$dir"/.dev.vars "$dir"/.dev.vars.* "$dir"/.env "$dir"/.env.*; do
    [ -f "$f" ] || continue
    name=${f##*/}
    case "$name" in *.example) continue ;; esac
    printf '%s\n' "$name"
  done
}
