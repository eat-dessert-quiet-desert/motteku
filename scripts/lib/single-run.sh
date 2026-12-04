#!/usr/bin/env bash
#
# 同じ名前の処理を**マシン全体で同時に1本だけ**通す（worktree をまたぐ排他。理由と実測は docs/worktree.md）。
#
# 依存: なし（bash / ps / awk / mkdir だけ）。gate.sh・with-lock.sh・worktree の片づけが source し、
# vitest からは heavy-lock.ts が bash を起こして使う。
#
#   . scripts/lib/single-run.sh
#   single_run_lock "$SINGLE_RUN_HEAVY"   # 取れるまで待って返る。待った秒数は $SINGLE_RUN_WAITED
#
# - **重い工程は全部同じ名前（$SINGLE_RUN_HEAVY）で並ぶ。** 名前が割れると互いを知らないまま両方走る。
#   名前はここで1回だけ決め、呼ぶ側は書き写さない（heavy-lock.ts もこのファイルから読む）
# - **mkdir でロックする。** macOS に flock(1) が無く、mkdir は POSIX でアトミック
# - **入れ子は素通り。** ゲートはロックを持ったまま中で test / build を呼ぶ。取得済みの名前を SINGLE_RUN_HELD で
#   子へ伝え、同じ名前の2回目は待たない（自分を待って固まらない）。伝わるのは子孫だけなので、別の worktree からは塞がったまま
# - **置き去りは持ち主の PID の生死で片づける。** 時間で切ると、正当に長く掛かっている先行を追い越す。
#   手で消すなら `rm -rf "${TMPDIR:-/tmp}/<名前>.lock"`
# - **持ち主を別のプロセスにできる（SINGLE_RUN_OWNER_PID）。** bash 以外（vitest の本体）が持つときの口。
#   そのときは抜けるときの取り外し（trap）を張らない。外すのは持ち主の役目で、外し損ねても持ち主が死ねば置き去りとして片づく
# - **先行が生きたまま詰まっているときは、待つ側へ材料を出すだけで解かない。** PID が生きていれば片づかないので、
#   待ちの1行に「先行の CPU 時間が伸びているか」と、伸びていなければ木の末端で止まっているコマンドを添える。
#   CPU 0% は「詰まっている」と「相手待ちで正しく寝ている」の両方に出るので、時間で自動に解かない

# 重い工程が共有する1つの名前。**値を変えてはならない。** 作業場所は同時に更新されないので、変えた瞬間に
# 新しい名前で並ぶ worktree と古い名前で並ぶ worktree に列が割れ、互いを知らないまま両方走る。
# /tmp を共有する別のリポジトリと割れないよう、プロジェクト名を入れてある。
SINGLE_RUN_HEAVY=motteku-heavy

# 待ちの1行を出す間隔（秒）。**先行が動いているかの判定もこの間隔で見る**ので、細かくすると
# 「たまたま CPU を使わなかった一瞬」を詰まり扱いしやすくなる。env で上書きできるのは
# **テストが実時間を縮めるため**（既定のままだと1件で40秒超かかる）。
SINGLE_RUN_NOTICE_EVERY=${SINGLE_RUN_NOTICE_EVERY:-30}
case $SINGLE_RUN_NOTICE_EVERY in
  '' | 0 | *[!0-9]*) SINGLE_RUN_NOTICE_EVERY=30 ;;
esac

# 取得済みロックの置き場（trap から消すために持つ）。未取得なら空。
SINGLE_RUN_LOCK=""
# 取得済みロックの名前（release で $SINGLE_RUN_HELD から取り除くために持つ）。
SINGLE_RUN_NAME=""
# 直前の single_run_lock が順番待ちに使った秒数（呼ぶ側が「待ち」と「本体」を分けて出すため）。
SINGLE_RUN_WAITED=0
# 自分と祖先が取得済みの名前（空白区切り）。子プロセスへ渡すので export する（入れ子）。
export SINGLE_RUN_HELD="${SINGLE_RUN_HELD:-}"

# single_run_release … 自分が取ったロックだけを外す。取っていなければ何もしない。
single_run_release() {
  [ -n "$SINGLE_RUN_LOCK" ] || return 0
  rm -rf "$SINGLE_RUN_LOCK"
  SINGLE_RUN_LOCK=""
  # 空白の詰め方は気にしない（取得側の照合が前後に空白を足した形で見るため、余分な空白は無害）。
  local held=" $SINGLE_RUN_HELD "
  SINGLE_RUN_HELD=${held/ $SINGLE_RUN_NAME / }
  export SINGLE_RUN_HELD
  SINGLE_RUN_NAME=""
}

# single_run_tree_report <PID> … 先行が動いているかを見るための1回のサンプル。
#
#   1行目 … その PID と子孫が使った CPU 時間の合計（1/100秒）。**前回との差だけを見る**ので、
#            絶対値の意味は問わない。子が終わると合計は減るが、それも「動いた」証拠になる。
#   2行目以降 … 木のうち**自分の子を持たないもの**（＝実際に待っているコマンド）を数行。
#            止まっているときだけ呼ぶ側が出す。
#
# `ps` は1回しか呼ばない（両方を別々に取ると同じ木を2回たどることになる）。`pgrep -P` の再帰は
# プロセス1つにつき1プロセス起こすので、木が大きいほど重い＝30秒ごとに叩くには向かない。
# CPU 時間の書式は `[[日-][時:]分:]秒[.1/100秒]`（macOS は分が60を超える形で出る: `161:28.17`）。
#
# **Linux では CPU 時間を `ps` ではなく `/proc/<PID>/stat` から読む**。procps の `time` は
# 1秒単位（`00:00:02`）で、1/100秒まで出るのは macOS だけ。確認の間隔が短いと、CPU を取り合って
# 間隔の中で1秒ぶん回れなかった先行が「動いていない」と測られる。`/proc` が無い macOS は `ps` のままで足りる。
single_run_tree_report() {
  ps -Ao pid=,ppid=,time=,command= 2>/dev/null | awk -v root="$1" -v max=3 -v hz="$(getconf CLK_TCK 2>/dev/null)" '
    function centis(v,   f, n, i, s, c, d) {
      c = 0
      d = 0
      # Linux は1日を超えると `日-時:分:秒` になる。
      if (v ~ /-/) {
        split(v, f, "-")
        d = f[1] + 0
        v = f[2]
      }
      if (v ~ /\./) {
        n = split(v, f, ".")
        c = f[2] + 0
        if (length(f[2]) == 1) c *= 10
        v = f[1]
      }
      n = split(v, f, ":")
      s = 0
      for (i = 1; i <= n; i++) s = s * 60 + (f[i] + 0)
      return (d * 86400 + s) * 100 + c
    }
    # /proc/<PID>/stat の utime + stime（1/100秒に直す）。読めなければ -1（＝ps の値を使う）。
    # 2番目の欄（コマンド名）は括弧の中に空白を含みうるので、最後の ")" より後ろで数える。
    function proccentis(p,   file, line, f) {
      if (hz + 0 <= 0) return -1
      file = "/proc/" p "/stat"
      if ((getline line < file) <= 0) return -1
      close(file)
      split(substr(line, match(line, /\)[^)]*$/) + 2), f, " ")
      return int((f[12] + f[13]) * 100 / hz)
    }
    {
      n++
      pid[n] = $1 ""
      ppid[n] = $2 ""
      cpu[n] = centis($3)
      haschild[$2 ""] = 1
      c = ""
      for (i = 4; i <= NF; i++) c = c (i > 4 ? " " : "") $i
      cmd[n] = c
    }
    END {
      # 木を広げる（親が木に入っていれば子も入る）。行の並びは親子順とは限らないので、
      # 増えなくなるまで繰り返す。
      tree[root ""] = 1
      changed = 1
      while (changed) {
        changed = 0
        for (i = 1; i <= n; i++) {
          if (!tree[pid[i]] && tree[ppid[i]]) { tree[pid[i]] = 1; changed = 1 }
        }
      }
      total = 0
      for (i = 1; i <= n; i++) {
        if (!tree[pid[i]]) continue
        v = proccentis(pid[i])
        total += (v >= 0 ? v : cpu[i])
      }
      print total
      shown = 0
      for (i = 1; i <= n && shown < max; i++) {
        if (tree[pid[i]] && !haschild[pid[i]]) {
          printf "      %s %s\n", pid[i], substr(cmd[i], 1, 100)
          shown++
        }
      }
    }
  '
}

# single_run_lock <名前> … 取れるまで待つ。待っている間は「何を待っているか」を出す。
single_run_lock() {
  local name=$1
  local lock="${TMPDIR:-/tmp}/${name}.lock"
  local owner pid started path blank=0 now
  local report idle note cpu_now cpu_prev="" cpu_pid="" cpu_since=0
  SINGLE_RUN_WAITED=0

  # 入れ子（ゲートが中で `pnpm test` を呼ぶ）。自分が既に持っている名前は待たない。
  case " $SINGLE_RUN_HELD " in
    *" $name "*) return 0 ;;
  esac

  while ! mkdir "$lock" 2>/dev/null; do
    # 持ち主になるはずのプロセスが待っている間に死んだら、待つのをやめる。続けると後で
    # 死んだ PID の名前でロックを取り、次に待つ側に「置き去り」として片づけさせることになる。
    if [ -n "${SINGLE_RUN_OWNER_PID:-}" ] && ! kill -0 "$SINGLE_RUN_OWNER_PID" 2>/dev/null; then
      return 1
    fi
    owner=$(cat "$lock/owner" 2>/dev/null || true)

    if [ -z "$owner" ]; then
      # mkdir が通ってから owner を書くまでの一瞬かもしれないので、すぐ置き去り扱いにしない。
      # 数秒たっても書かれないなら、書く前に落ちた（＝誰も待っていない）と見て片づける。
      blank=$((blank + 1))
      if [ "$blank" -gt 5 ]; then
        rm -rf "$lock"
        blank=0
      fi
      sleep 1
      SINGLE_RUN_WAITED=$((SINGLE_RUN_WAITED + 1))
      continue
    fi
    blank=0

    # owner の書式は `<PID> <開始エポック秒> <作業場所のパス>`。パスに空白が入っても
    # read の最後の変数が行末まで受けるので崩れない。
    read -r pid started path <<<"$owner"
    if ! kill -0 "$pid" 2>/dev/null; then
      printf '  先行（PID %s）はもういない。置き去りのロックを片づける: %s\n' "$pid" "$lock"
      rm -rf "$lock"
      continue
    fi

    # 30秒ごとに1行。**何を待っているか**（先行の作業場所と経過）が分からないと、
    # 「止まった」のか「並んでいる」のかが呼ぶ側から区別できない（実際に「ハングした」と見えた症状そのもの）。
    if [ "$((SINGLE_RUN_WAITED % SINGLE_RUN_NOTICE_EVERY))" -eq 0 ]; then
      now=$(date +%s)
      case $started in
        '' | *[!0-9]*) started=$now ;;
      esac

      # 先行が動いているか。前回のサンプルと1/100秒も変わっていなければ、
      # 木の誰も CPU を使っていない＝詰まっている疑い。
      report=$(single_run_tree_report "$pid")
      cpu_now=${report%%$'\n'*}
      idle=${report#*$'\n'}
      # 1行しか無い（＝末端が拾えなかった）なら、丸ごと合計なので末端は無い扱いにする。
      # `&&` の一行に畳まないのは、呼ぶ側が `set -e` を張ったときに**偽で落ちる**ため。
      if [ "$idle" = "$report" ]; then idle=""; fi
      if [ "$pid" != "$cpu_pid" ] || [ -z "$cpu_now" ]; then
        # 初回、先行が入れ替わった直後、`ps` が読めなかったとき（＝比べる相手がない）。
        cpu_since=0
      elif [ "$cpu_now" = "$cpu_prev" ]; then
        cpu_since=$((cpu_since + SINGLE_RUN_NOTICE_EVERY))
      else
        cpu_since=0
      fi
      cpu_pid=$pid
      cpu_prev=$cpu_now

      note=""
      if [ "$cpu_since" -gt 0 ]; then note="（先行は ${cpu_since}秒 CPU を使っていません）"; fi
      printf '  順番待ち %d秒 … 先行: %s（PID %s・%d秒経過）%s\n' \
        "$SINGLE_RUN_WAITED" "$path" "$pid" "$((now - started))" "$note"
      if [ -n "$note" ] && [ -n "$idle" ]; then
        printf '    ⚠️ 先行の中で止まっているのはこれ（詰まっているなら、このコマンドを手で落とすと列が進む）:\n'
        printf '%s\n' "$idle"
      fi
    fi
    sleep 1
    SINGLE_RUN_WAITED=$((SINGLE_RUN_WAITED + 1))
  done

  SINGLE_RUN_LOCK="$lock"
  SINGLE_RUN_NAME="$name"
  SINGLE_RUN_HELD="$SINGLE_RUN_HELD $name"
  export SINGLE_RUN_HELD
  # 持ち主が別のプロセスなら取り外しはそちらの役目（上の「持ち主を呼んだ側のプロセスにする」）。
  if [ -z "${SINGLE_RUN_OWNER_PID:-}" ]; then trap single_run_release EXIT INT TERM; fi
  printf '%s %s %s\n' "${SINGLE_RUN_OWNER_PID:-$$}" "$(date +%s)" "$PWD" >"$lock/owner"
}
