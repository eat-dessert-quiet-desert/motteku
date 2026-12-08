/**
 * タスクごとの worktree を作る・消す・片づける仕掛け（scripts/worktree/）を、シェルごと起こして確かめる（docs/worktree.md）。
 *
 * **このリポジトリ自身には当てない。** 毎回、一時ディレクトリに origin（bare）と本体のクローンを作り、cwd をそこに置く
 * （判定を間違えたスクリプトが、テストを走らせている worktree を消しうる）。GitHub には繋がない。
 * `pnpm` は husky の代わりに `.husky/_/pre-commit` を作るだけの偽物、`gh` は PR の一覧を返すだけの偽物を PATH に差し込む。
 * ロックの置き場（TMPDIR）も一時ディレクトリにして、手元で走っている本物のゲートと取り合わない。
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "../lib/testing/child-env.ts";
import { REPO_ROOT } from "../lib/testing/sources.ts";

const BASE = realpathSync(mkdtempSync(join(tmpdir(), "motteku-wt-")));
afterAll(() => rmSync(BASE, { recursive: true, force: true }));

const SCRIPTS = join(REPO_ROOT, "scripts", "worktree");
const LOCKS = join(BASE, "locks");
const BIN = join(BASE, "bin");
mkdirSync(LOCKS);
mkdirSync(BIN);

// husky の prepare の代わり。NO_HOOKS なら何も作らない（フックが用意されなかった形）。
writeFileSync(
  join(BIN, "pnpm"),
  [
    "#!/bin/sh",
    '[ "$1" = install ] || exit 0',
    '[ -z "${NO_HOOKS:-}" ] || exit 0',
    "mkdir -p .husky/_ && echo '*' > .husky/_/.gitignore",
    "printf '#!/bin/sh\\n' > .husky/_/pre-commit && chmod +x .husky/_/pre-commit",
    "",
  ].join("\n"),
);
chmodSync(join(BIN, "pnpm"), 0o755);
// GraphQL の答えの代わり。GH_FAIL なら問い合わせに失敗した形。
writeFileSync(join(BIN, "gh"), '#!/bin/sh\n[ -z "${GH_FAIL:-}" ] || exit 1\ncat "$GH_JSON"\n');
chmodSync(join(BIN, "gh"), 0o755);

let seq = 0;
const SECRET = "DEV_ONLY_VALUE_SHOULD_NOT_BE_PRINTED";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
    env: childEnv(),
    encoding: "utf8",
    timeout: CHILD_TIMEOUT_MS,
  }).trim();
}

/** origin（bare）と、それを origin にした本体のクローン。本体には手元の秘密のファイルを1つ置く。 */
function repo() {
  const dir = join(BASE, `r${String(seq++)}`);
  mkdirSync(dir);
  const origin = join(dir, "origin.git");
  const main = join(dir, "app");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin], { env: childEnv(), timeout: CHILD_TIMEOUT_MS });
  execFileSync("git", ["init", "-q", "-b", "main", main], { env: childEnv(), timeout: CHILD_TIMEOUT_MS });
  writeFileSync(join(main, "README.md"), "x\n");
  writeFileSync(join(main, ".gitignore"), ".claude/worktrees/\n.env*\n.dev.vars*\n");
  git(main, "add", ".");
  git(main, "commit", "-q", "-m", "init");
  git(main, "remote", "add", "origin", origin);
  git(main, "push", "-q", "origin", "main");
  git(main, "fetch", "-q", "origin");
  git(main, "config", "core.hooksPath", ".husky/_");
  writeFileSync(join(main, ".dev.vars"), `API_KEY=${SECRET}\n`);
  writeFileSync(join(main, ".dev.vars.example"), "API_KEY=dummy\n");
  return { dir, main, home: join(main, ".claude", "worktrees") };
}

/** 本体に、ブランチを持つ worktree を直に足す（片づけの対象を作る）。 */
function addWorktree(main: string, branch: string, dir: string) {
  const path = join(main, ".claude", "worktrees", dir);
  git(main, "worktree", "add", "-q", "-b", branch, path, "origin/main");
  return path;
}

function sh(cwd: string, args: string[], opts: { input?: string; env?: Record<string, string> } = {}) {
  const r = spawnSync("bash", args, {
    cwd,
    input: opts.input ?? "",
    encoding: "utf8",
    env: childEnv({
      PATH: `${BIN}:${process.env["PATH"] ?? ""}`,
      TMPDIR: LOCKS,
      SINGLE_RUN_HELD: "",
      WT_GH: join(BIN, "gh"),
      GH_JSON: join(BASE, "none.json"),
      ...opts.env,
    }),
    timeout: CHILD_TIMEOUT_MS,
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
const wt = (script: string, cwd: string, args: string[] = [], opts: Parameters<typeof sh>[2] = {}) =>
  sh(cwd, [join(SCRIPTS, script), ...args], opts);
const lib = (cwd: string, fn: string, ...args: string[]) =>
  sh(cwd, ["-c", `. "$0"; ${fn} "$@"`, join(SCRIPTS, "lib.sh"), ...args]).stdout.trim();

writeFileSync(join(BASE, "none.json"), JSON.stringify({ data: { repository: {} } }));
/** マージ済みの PR の一覧を返すように偽の gh を仕込む。 */
function mergedPrs(prs: { branch: string; oid: string }[]) {
  const file = join(BASE, `prs${String(seq++)}.json`);
  const nodes = prs.map((p, i) => ({ number: i + 1, headRefName: p.branch, headRefOid: p.oid }));
  writeFileSync(file, JSON.stringify({ data: { repository: { b0: { nodes } } } }));
  return { GH_JSON: file };
}

describe("名前から決まるもの（lib.sh）", () => {
  it("名前の形から種類・番号・ディレクトリ名を決める", () => {
    const { main } = repo();
    expect(lib(main, "wt_parse_name", "chore-13-some-task")).toBe("chore|13|some-task|13-some-task");
    expect(lib(main, "wt_parse_name", "fix/13-bug")).toBe("fix|13|bug|13-bug");
    expect(lib(main, "wt_parse_name", "13")).toBe("|13||13");
    expect(lib(main, "wt_parse_name", "chore-13")).toBe("|13||13");
    expect(lib(main, "wt_parse_name", "13-some-task")).toBe("?|13|some-task|13-some-task");
    expect(lib(main, "wt_parse_name", "agent-a1b2")).toBe("wt|||agent-a1b2");
  });

  it("置き場は worktree の中から呼んでも本体基準で、探すのは置き場ではなく登録から", () => {
    const { dir, main, home } = repo();
    const inside = addWorktree(main, "chore/1-a", "1-a");
    const outside = join(dir, "elsewhere", "2-b");
    git(main, "worktree", "add", "-q", "-b", "chore/2-b", outside, "origin/main");
    expect(lib(inside, "wt_home")).toBe(home);
    expect(lib(inside, "wt_find", "2-b")).toBe(outside);
    expect(lib(main, "wt_find", "nothing")).toBe("");
  });

  it("秘密のファイルの名前は雛形（*.example）を除く", () => {
    const { main } = repo();
    expect(lib(main, "wt_secret_names", main).split("\n")).toEqual([".dev.vars"]);
  });
});

describe("作る（create.sh・setup.sh）", { timeout: 15_000 }, () => {
  it("stdout は worktree の絶対パスだけで、ブランチは origin/main から上流なしで切る", () => {
    const { main, home } = repo();
    const r = wt("create.sh", main, ["chore-7-trial"]);
    expect(r.stderr).not.toContain(SECRET);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toBe(`${join(home, "7-trial")}\n`);
    const path = r.stdout.trim();
    expect(git(path, "branch", "--show-current")).toBe("chore/7-trial");
    expect(git(path, "rev-parse", "HEAD")).toBe(git(main, "rev-parse", "origin/main"));
    expect(
      spawnSync("git", ["-C", path, "rev-parse", "@{u}"], { env: childEnv(), timeout: CHILD_TIMEOUT_MS }).status,
    ).not.toBe(0);
  });

  it("Claude Code のフックの入力（stdin の JSON）でも作る", () => {
    const { main, home } = repo();
    const r = wt("create.sh", REPO_ROOT, [], { input: JSON.stringify({ name: "docs-8-trial", cwd: main }) });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toBe(`${join(home, "8-trial")}\n`);
  });

  it("本体の秘密のファイルを写し、値は出さず、既にあるものは上書きしない", () => {
    const { main } = repo();
    const path = wt("create.sh", main, ["chore-9-trial"]).stdout.trim();
    expect(readFileSync(join(path, ".dev.vars"), "utf8")).toBe(`API_KEY=${SECRET}\n`);
    writeFileSync(join(path, ".dev.vars"), "API_KEY=changed-in-worktree\n");
    const again = wt("setup.sh", main, [path]);
    expect(again.status, again.stderr).toBe(0);
    expect(again.stderr).toContain("もうあるので触らなかった: .dev.vars");
    expect(readFileSync(join(path, ".dev.vars"), "utf8")).toBe("API_KEY=changed-in-worktree\n");
    expect(existsSync(join(path, ".dev.vars.example"))).toBe(false);
  });

  it("同じ名前でもう一度呼ぶと、作り直さずに同じパスを返す（冪等）", () => {
    const { main } = repo();
    const first = wt("create.sh", main, ["chore-10-trial"]);
    const second = wt("create.sh", main, ["chore-10-trial"]);
    expect(second.status, second.stderr).toBe(0);
    expect(second.stdout).toBe(first.stdout);
    expect(second.stderr).toContain("もうある");
  });

  it("種類の無い名前では作らない", () => {
    const { main, home } = repo();
    const r = wt("create.sh", main, ["11-trial"]);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("種類が無い");
    expect(existsSync(join(home, "11-trial"))).toBe(false);
  });

  it("同じ issue 番号の worktree があれば、種類や slug が違っても作らない", () => {
    const { main, home } = repo();
    addWorktree(main, "feat/12-a", "12-a");
    const r = wt("create.sh", main, ["fix-12-b"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("#12 はもう");
    expect(existsSync(join(home, "12-b"))).toBe(false);
  });

  it("番号だけなら、既にあるブランチへ入り直す", () => {
    const { main, home } = repo();
    git(main, "branch", "fix/14-bug", "origin/main");
    const r = wt("create.sh", main, ["14"]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toBe(`${join(home, "14-bug")}\n`);
    expect(git(r.stdout.trim(), "branch", "--show-current")).toBe("fix/14-bug");
  });

  it("コミット前のフックが用意されなければ、失敗で終わる", () => {
    const { main } = repo();
    const r = wt("create.sh", main, ["chore-15-trial"], { env: { NO_HOOKS: "1" } });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("コミット前のフック");
  });
});

describe("1本消す（remove.sh）", { timeout: 15_000 }, () => {
  it("本体と、登録されていないパスは消さない", () => {
    const { dir, main } = repo();
    const stray = join(dir, "stray");
    mkdirSync(stray);
    expect(wt("remove.sh", main, [main]).status).not.toBe(0);
    expect(wt("remove.sh", main, [stray]).status).not.toBe(0);
    expect(existsSync(join(main, "README.md"))).toBe(true);
    expect(existsSync(stray)).toBe(true);
  });

  it("中でまだプロセスが動いていれば、消さずに PID を出す", async () => {
    const { main } = repo();
    const path = addWorktree(main, "chore/20-a", "20-a");
    const child = spawn("sleep", ["30"], { cwd: path, env: childEnv(), stdio: "ignore" });
    try {
      await new Promise((r) => child.once("spawn", r));
      const r = wt("remove.sh", main, ["20-a"]);
      expect(r.status).not.toBe(0);
      expect(r.stderr).toContain(`PID: ${String(child.pid)}`);
      expect(existsSync(path)).toBe(true);
    } finally {
      child.kill();
    }
  });

  it("誰も使っていなければ消し、ブランチは残す。無視されたファイル（秘密・D1）は一緒に消える", () => {
    const { main } = repo();
    const path = addWorktree(main, "chore/21-a", "21-a");
    writeFileSync(join(path, ".dev.vars"), "x\n");
    mkdirSync(join(path, ".claude", "worktrees"), { recursive: true });
    const r = wt("remove.sh", main, ["21-a"]);
    expect(r.status, r.stderr).toBe(0);
    expect(existsSync(path)).toBe(false);
    expect(git(main, "branch", "--list", "chore/21-a")).toContain("chore/21-a");
  });

  it("追跡外のファイルがあれば消さない（--force を付けない）", () => {
    const { main } = repo();
    const path = addWorktree(main, "chore/22-a", "22-a");
    writeFileSync(join(path, "notes.md"), "x\n");
    expect(wt("remove.sh", main, [path]).status).not.toBe(0);
    expect(existsSync(join(path, "notes.md"))).toBe(true);
  });
});

describe("マージ済みの片づけ（prune.sh）", { timeout: 15_000 }, () => {
  const prune = (main: string, prs: { branch: string; oid: string }[], args: string[] = [], env = {}) =>
    wt("prune.sh", main, ["--no-fetch", ...args], { env: { ...mergedPrs(prs), ...env } });

  it("条件を全部満たすものは、2本続けて消し、ブランチの戻し方を出す", () => {
    const { main } = repo();
    const a = addWorktree(main, "chore/30-a", "30-a");
    const b = addWorktree(main, "chore/31-b", "31-b");
    const oid = git(main, "rev-parse", "origin/main");
    const r = prune(main, [
      { branch: "chore/30-a", oid },
      { branch: "chore/31-b", oid },
    ]);
    expect(r.status, r.stderr).toBe(0);
    expect(existsSync(a)).toBe(false);
    expect(existsSync(b)).toBe(false);
    expect(git(main, "branch", "--list", "chore/30-a")).toBe("");
    expect(r.stderr).toContain(`git branch chore/30-a ${oid}`);
  });

  it("lsof が無い環境では一覧の取得に失敗する", () => {
    const { main, dir } = repo();
    const bin = join(dir, "tools");
    mkdirSync(bin);
    const result = sh(main, [
      "-c",
      `
      . "$1"
      for tool in awk sort; do ln -s "$(command -v "$tool")" "$2/$tool"; done
      PATH="$2"
      set -o pipefail
      wt_busy_pids "$PWD" "$$"
    `,
      "sh",
      join(SCRIPTS, "lib.sh"),
      bin,
    ]);
    expect(result.status).not.toBe(0);
  });

  it.each([127, 2])("プロセス列挙が終了値 %i なら両方の削除口が作業場所とブランチを保つ", (code) => {
    const { main, dir } = repo();
    const branch = "fix/109-check";
    const path = addWorktree(main, branch, "109-check");
    const bin = join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "lsof"), `#!/bin/sh\nexit ${code}\n`, { mode: 0o755 });
    const env = { PATH: `${bin}:${BIN}:${process.env["PATH"] ?? ""}` };
    const remove = wt("remove.sh", main, [path], { env });
    expect(remove.status).not.toBe(0);
    expect(remove.stderr).toContain("一覧");
    expect(prune(main, [{ branch, oid: git(main, "rev-parse", "origin/main") }], [], env).stderr).toContain("一覧");
    expect(existsSync(path)).toBe(true);
    expect(git(main, "branch", "--list", branch)).toContain(branch);
  });

  it("--dry-run は何も消さない", () => {
    const { main } = repo();
    const a = addWorktree(main, "chore/32-a", "32-a");
    const r = prune(main, [{ branch: "chore/32-a", oid: git(main, "rev-parse", "origin/main") }], ["--dry-run"]);
    expect(r.stderr).toContain("消す予定: worktree");
    expect(existsSync(a)).toBe(true);
    expect(git(main, "branch", "--list", "chore/32-a")).toContain("chore/32-a");
  });

  it("追跡外のファイルがあれば、dry-run でも「消す予定」にせず、理由つきで残す", () => {
    const { main } = repo();
    const a = addWorktree(main, "chore/33-a", "33-a");
    writeFileSync(join(a, "AGENTS.md"), "x\n");
    const prs = [{ branch: "chore/33-a", oid: git(main, "rev-parse", "origin/main") }];
    for (const args of [["--dry-run"], []]) {
      const r = prune(main, prs, args);
      expect(r.stderr).toContain("残す chore/33-a");
      expect(r.stderr).toContain("AGENTS.md");
      expect(existsSync(a)).toBe(true);
    }
  });

  it("マージ済みの PR の head より後にコミットがあれば残す", () => {
    const { main } = repo();
    const a = addWorktree(main, "chore/34-a", "34-a");
    const oid = git(main, "rev-parse", "origin/main");
    git(a, "commit", "-q", "--allow-empty", "-m", "after merge");
    const r = prune(main, [{ branch: "chore/34-a", oid }]);
    expect(r.stderr).toContain("head より後にコミットがある");
    expect(existsSync(a)).toBe(true);
  });

  it("GitHub に問い合わせられなければ、ブランチは何も消さない", () => {
    const { main } = repo();
    const a = addWorktree(main, "chore/35-a", "35-a");
    const r = prune(main, [{ branch: "chore/35-a", oid: git(main, "rev-parse", "origin/main") }], [], { GH_FAIL: "1" });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("何も消さない");
    expect(existsSync(a)).toBe(true);
  });

  it("detached HEAD の worktree は、origin/main に取り込み済みなら消し、無いコミットを持つなら残す", () => {
    const { main, home } = repo();
    const merged = join(home, "merged");
    const local = join(home, "local");
    git(main, "worktree", "add", "-q", "--detach", merged, "origin/main");
    git(main, "worktree", "add", "-q", "--detach", local, "origin/main");
    git(local, "commit", "-q", "--allow-empty", "-m", "only here");
    const r = prune(main, []);
    expect(r.status, r.stderr).toBe(0);
    expect(existsSync(merged)).toBe(false);
    expect(existsSync(local)).toBe(true);
    expect(r.stderr).toContain("origin/main に無い");
  });
});

describe("pull の後の片づけ（.husky/post-merge）", { timeout: 15_000 }, () => {
  const HOOK = join(REPO_ROOT, ".husky", "post-merge");
  const hook = (cwd: string, env: Record<string, string> = {}) =>
    sh(cwd, ["-c", 'sh -e "$0"', HOOK], { env: { CI: "", SKIP_WT_PRUNE: "", ...env } });
  const log = (main: string) => join(main, ".git", "wt-prune.log");
  const fakePrune = (main: string, body: string) => {
    mkdirSync(join(main, "scripts", "worktree"), { recursive: true });
    writeFileSync(join(main, "scripts", "worktree", "prune.sh"), body);
  };
  async function waitFor(main: string, text: string): Promise<string> {
    for (let i = 0; i < 100; i++) {
      const s = existsSync(log(main)) ? readFileSync(log(main), "utf8") : "";
      if (s.includes(text)) return s;
      await new Promise((r) => setTimeout(r, 100));
    }
    return existsSync(log(main)) ? readFileSync(log(main), "utf8") : "";
  }

  it("worktree の中の pull では何もしない", () => {
    const { main } = repo();
    const a = addWorktree(main, "chore/40-a", "40-a");
    expect(hook(a).status).toBe(0);
    expect(existsSync(log(main))).toBe(false);
  });

  it("SKIP_WT_PRUNE=1 なら本体でも起動しない", () => {
    const { main } = repo();
    const r = sh(main, ["-c", 'sh -ec "trap wait EXIT; . $0"', HOOK], { env: { CI: "", SKIP_WT_PRUNE: "1" } });
    expect(r.status).toBe(0);
    expect(existsSync(log(main))).toBe(false);
  });

  it("片づけの終わりを待たずに抜け、結果はログに残る", async () => {
    const { main } = repo();
    fakePrune(main, "sleep 3\necho slow-prune-done\n");
    const started = Date.now();
    expect(hook(main).status).toBe(0);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(await waitFor(main, "slow-prune-done")).toContain("slow-prune-done");
  });

  it("片づけを利用者のシェル経由で起こす（gh のアカウントの切り替えを通す）", async () => {
    const { main } = repo();
    fakePrune(main, 'echo "gh=$GH_CONFIG_DIR"\n');
    const userShell = join(main, "user-shell");
    writeFileSync(userShell, '#!/bin/sh\nexport GH_CONFIG_DIR=from-user-shell\nexec /bin/sh "$@"\n', { mode: 0o755 });
    expect(hook(main, { SHELL: userShell }).status).toBe(0);
    expect(await waitFor(main, "gh=")).toContain("gh=from-user-shell");
  });
});
