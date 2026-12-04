#!/usr/bin/env bash
# 品質ゲート。push の前（.husky/pre-push）・手で叩くとき（pnpm gate）・CI（.github/workflows/ci.yml）が同じこれを回す。
# 入口を1本にしているのは、CI と手元で工程がずれないようにするため。工程を足すときはここに足す。
#
#   bash scripts/gate.sh                        … 手で回す（pnpm gate）
#   bash scripts/gate.sh --hook <remote> <url>  … pre-push のフックから（標準入力に送る ref の一覧）
#
# ## 手元では1本ずつ（scripts/lib/single-run.sh）
#
# 複数の worktree で同時に回すと、1本ずつ回すより遅くなりマシンが唸るので、ゲート全体を重い工程の列に並ばせる
# （CI は並ぶ相手がいないので並ばない）。中で呼ぶ build・test などは入れ子なので待たない。
#
# ## 通過の記録（scripts/lib/gate-pass.sh）
#
# 通過したら、作業ツリーが開始時・終了時とも綺麗で HEAD が同じときだけ、そのコミットを記録する。
# pre-push のフックは、送るコミットが全部記録済みならゲートを回し直さずに返す。push は SSH なので、
# フックの中で長く待つと GitHub が接続を切り「通過」と出たのに push されない。フックの中で SSH_IDLE_LIMIT を
# 超えたら、記録してから落とす（もう一度 push すれば記録ですぐ通る）。
#
# ## レーン（並列）
#
#   A: typecheck → lint → build   … lint は型情報つきで tsc と同じ対象を読む。build は Vite（型を見ない）
#   B: test → test:shell           … node の層と、フック・このスクリプトをシェルごと起こす層
#   C: lockfile → format:check     … 誰とも競合しない
#
# ## 落ちたときの出し方
#
# 各工程の出力は一旦ログへ溜め、落ちた工程の分だけまとめて出す（並列だと混ざって読めない）。
# レーンの中でも先に落ちた工程で打ち切らない。1回で全部の失敗を見せる方が、やり直しの回数が減る。
#
# ## 手元と CI の違い
#
# 手元だけ lint と format:check に --cache を付ける。eslint のキャッシュはそのファイル自身の変更でしか
# 無効にならず、依存先の型が変わったときに型情報つきのルールの検知が漏れうるので、CI（CI=true）は全ファイルを見る。
set -uo pipefail
cd "$(dirname "$0")/.."
GATE_STARTED=$(date +%s)

# GitHub が SSH のアイドルの接続を切るまで（実測で約6分）より手前。フックが始まる前の ref の受け取りの分を見る。
SSH_IDLE_LIMIT=300
hook=false
hook_url=""
if [ "${1:-}" = "--hook" ]; then
  hook=true
  hook_url=${3:-}
fi

# git のフックとして呼ばれると、git が GIT_DIR などを env に入れる（worktree では必ず入る）。残したまま
# テストを回すと、テストが一時ディレクトリで叩く git がこのリポジトリに当たる。
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)

# devEngines.runtime で入れた Node（.nvmrc と同じメジャー）を先に使う。husky からは素のシェルの PATH で呼ばれるため。
export PATH="$PWD/node_modules/.bin:$PATH"
. scripts/lib/gate-node.sh
check_node_major .nvmrc || exit 1

. scripts/lib/gate-pass.sh
if $hook; then
  hook_input=$(cat)
  if gate_pass_covers "$hook_input"; then
    echo "品質ゲートを通過済みのコミットなので、回し直さない（$(gate_pass_file)）"
    exit 0
  fi
fi

# ゲート全体を重い工程の列に並ばせる。レーンの trap より前に取る（取った後の INT / TERM は stop_lanes が抜けて、
# 抜けるときにロックが外れる）。
if [ -z "${CI:-}" ]; then
  . scripts/lib/single-run.sh
  single_run_lock "$SINGLE_RUN_HEAVY"
  [ "$SINGLE_RUN_WAITED" -eq 0 ] || printf '順番待ち %d秒 のあとに始める\n' "$SINGLE_RUN_WAITED"
fi
start_head=$(gate_clean_head)

GATE_PID=$$
CACHE=()
[ -n "${CI:-}" ] || CACHE=(--cache)

# 止められたら（Ctrl-C・kill・端末を閉じた）、まだ走っているレーンのプロセスグループを止めてから抜ける。
# bash の trap は抜けないので、何もしないと親だけ終わってレーンが走り続ける。
stop_lanes() {
  trap - INT TERM HUP
  echo
  echo "品質ゲートを止めた。レーンを止めてから抜ける"
  local running pid
  running=$(jobs -pr)
  for pid in $running; do
    kill -TERM -- "-$pid" 2>/dev/null
  done
  wait 2>/dev/null
  exit "$1"
}
trap 'stop_lanes 130' INT
trap 'stop_lanes 143' TERM
trap 'stop_lanes 129' HUP

# 親が trap を経ずに死んだとき（kill -9）に、自分のレーンのグループを止める見張り。
guard_lane() {
  (
    while kill -0 "$GATE_PID" 2>/dev/null; do sleep 2; done
    kill -TERM 0 2>/dev/null
  ) &
}

LOGDIR=$(mktemp -d "${TMPDIR:-/tmp}/motteku-gate.XXXXXX")
STARTED=$(date +%s)
. scripts/lib/gate-step.sh

echo "品質ゲート（3レーン並列）"

# 各レーンを自分のプロセスグループで起こす（set -m）。止めるときに pnpm → node → vitest のワーカーまでまとめて止めるため。
# set -m の下では背景のジョブの標準入力が端末のままなので、</dev/null で起こす（端末を読むと止まる）。
set -m
lanes=""

(
  guard_lane
  rc=0
  step typecheck pnpm run typecheck || rc=1
  step lint pnpm run lint "${CACHE[@]}" || rc=1
  step build pnpm run build || rc=1
  exit $rc
) </dev/null &
lanes="$lanes $!"

(
  guard_lane
  rc=0
  step test pnpm run test || rc=1
  step test:shell pnpm run test:shell || rc=1
  exit $rc
) </dev/null &
lanes="$lanes $!"

(
  guard_lane
  rc=0
  # package.json と pnpm-lock.yaml が食い違っていないか（node_modules には触らない）。
  step lockfile pnpm install --lockfile-only --frozen-lockfile --ignore-scripts || rc=1
  step format:check pnpm run format:check "${CACHE[@]}" || rc=1
  exit $rc
) </dev/null &
lanes="$lanes $!"
set +m

failed=0
for pid in $lanes; do
  wait "$pid" || failed=1
done

total=$(($(date +%s) - STARTED))

if [ "$failed" -eq 0 ]; then
  rm -rf "$LOGDIR"
  printf '品質ゲートを通過（%d秒）\n' "$total"
  end_head=$(gate_clean_head)
  if [ -n "$start_head" ] && [ "$start_head" = "$end_head" ]; then
    gate_pass_record "$end_head" && echo "通過を記録した（${end_head}）。このコミットの push はゲートを回し直さない"
  fi
  hook_sec=$(($(date +%s) - GATE_STARTED))
  case "$hook_url" in
    ssh://*) ssh=true ;;
    *://*) ssh=false ;;
    *:*) ssh=true ;; # git@github.com:owner/repo.git の形
    *) ssh=false ;;
  esac
  if $hook && $ssh && [ "$hook_sec" -ge "$SSH_IDLE_LIMIT" ]; then
    printf 'push のフックで %d秒 SSH の接続を開いたままにした。切られている恐れがあるので落とす。もう一度 push すれば記録ですぐ通る\n' "$hook_sec"
    exit 1
  fi
  exit 0
fi

echo
printf '品質ゲートで落ちた工程がある（%d秒）。ログ: %s\n' "$total" "$LOGDIR"
for rcfile in "$LOGDIR"/*.rc; do
  [ -f "$rcfile" ] || continue
  [ "$(cat "$rcfile")" = "0" ] && continue
  name=$(basename "$rcfile" .rc)
  echo
  echo "──── $name ────"
  cat "$LOGDIR/$name.log"
done
exit 1
