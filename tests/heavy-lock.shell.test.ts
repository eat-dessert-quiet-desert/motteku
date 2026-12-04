/**
 * 重い工程の順番待ち（scripts/lib/single-run.sh）と、品質ゲートの通過の記録（scripts/lib/gate-pass.sh）を
 * シェルごと起こして確かめる（docs/worktree.md）。
 *
 * ロックの置き場（TMPDIR）は一時ディレクトリにして、手元で走っている本物のゲートと取り合わない。
 * 通過の記録は、一時ディレクトリに作った git リポジトリで確かめる（このリポジトリには当てない）。
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "../lib/testing/child-env.ts";
import { REPO_ROOT } from "../lib/testing/sources.ts";
import { acquireHeavyLock, HEAVY_NAME } from "../scripts/lib/heavy-lock.ts";

const BASE = realpathSync(mkdtempSync(join(tmpdir(), "motteku-lock-")));
afterAll(() => rmSync(BASE, { recursive: true, force: true }));

const SINGLE_RUN = join(REPO_ROOT, "scripts", "lib", "single-run.sh");
const GATE_PASS = join(REPO_ROOT, "scripts", "lib", "gate-pass.sh");
let seq = 0;
const freshTmp = () => {
  const dir = join(BASE, `t${String(seq++)}`);
  mkdirSync(dir);
  return dir;
};

const bash = (cwd: string, script: string, env: Record<string, string> = {}) =>
  spawnSync("bash", ["-c", script], {
    cwd,
    encoding: "utf8",
    env: childEnv({ SINGLE_RUN_HELD: "", ...env }),
    timeout: CHILD_TIMEOUT_MS,
  });

describe("マシン全体の順番待ち（single-run.sh）", () => {
  it("先行が持っている間は待ち、外れたら取る。待った秒数と先行の作業場所を出す", async () => {
    const TMPDIR = freshTmp();
    const first = spawn("bash", ["-c", `. "${SINGLE_RUN}"; single_run_lock "$SINGLE_RUN_HEAVY"; echo held; sleep 2`], {
      cwd: BASE,
      env: childEnv({ TMPDIR, SINGLE_RUN_HELD: "" }),
      stdio: ["ignore", "pipe", "ignore"],
    });
    await new Promise<void>((r) => first.stdout.once("data", () => r()));
    const r = bash(BASE, `. "${SINGLE_RUN}"; single_run_lock "$SINGLE_RUN_HEAVY"; echo "waited=$SINGLE_RUN_WAITED"`, {
      TMPDIR,
      SINGLE_RUN_NOTICE_EVERY: "1",
    });
    expect(r.status, r.stderr).toBe(0);
    expect(Number(/waited=(\d+)/.exec(r.stdout)?.[1])).toBeGreaterThan(0);
    expect(r.stdout).toContain(`先行: ${BASE}`);
    expect(existsSync(join(TMPDIR, `${HEAVY_NAME}.lock`))).toBe(false);
  });

  it("親が同じ名前を持っていれば待たない（入れ子）", () => {
    const TMPDIR = freshTmp();
    mkdirSync(join(TMPDIR, `${HEAVY_NAME}.lock`));
    writeFileSync(join(TMPDIR, `${HEAVY_NAME}.lock`, "owner"), `${String(process.pid)} 0 ${BASE}\n`);
    const r = bash(BASE, `. "${SINGLE_RUN}"; single_run_lock "$SINGLE_RUN_HEAVY"; echo "waited=$SINGLE_RUN_WAITED"`, {
      TMPDIR,
      SINGLE_RUN_HELD: HEAVY_NAME,
    });
    expect(r.stdout).toContain("waited=0");
  });

  it("持ち主のプロセスがもういなければ、置き去りのロックを片づけて取る", () => {
    const TMPDIR = freshTmp();
    const dead = spawnSync("bash", ["-c", "echo $$"], {
      encoding: "utf8",
      env: childEnv(),
      timeout: CHILD_TIMEOUT_MS,
    }).stdout.trim();
    mkdirSync(join(TMPDIR, `${HEAVY_NAME}.lock`));
    writeFileSync(join(TMPDIR, `${HEAVY_NAME}.lock`, "owner"), `${dead} 0 ${BASE}\n`);
    const r = bash(BASE, `. "${SINGLE_RUN}"; single_run_lock "$SINGLE_RUN_HEAVY"; cat "$SINGLE_RUN_LOCK/owner"`, {
      TMPDIR,
    });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("置き去りのロックを片づける");
  });

  it("vitest の口（heavy-lock.ts）も同じ名前の列に並び、持ち主を vitest の本体にする", async () => {
    const TMPDIR = freshTmp();
    const release = await acquireHeavyLock({ env: childEnv({ TMPDIR, SINGLE_RUN_HELD: "" }) });
    const owner = readFileSync(join(TMPDIR, `${HEAVY_NAME}.lock`, "owner"), "utf8");
    expect(owner.split(" ")[0]).toBe(String(process.pid));
    release();
    expect(existsSync(join(TMPDIR, `${HEAVY_NAME}.lock`))).toBe(false);
  });

  it("with-lock.sh で包んだコマンドの終了コードをそのまま返す", () => {
    const TMPDIR = freshTmp();
    const r = bash(BASE, `bash "${join(REPO_ROOT, "scripts", "with-lock.sh")}" sh -c 'exit 3'`, { TMPDIR, CI: "" });
    expect(r.status).toBe(3);
  });
});

describe("品質ゲートの通過の記録（gate-pass.sh）", () => {
  function repo() {
    const dir = freshTmp();
    execFileSync("git", ["init", "-q", "-b", "main", dir], { env: childEnv(), timeout: CHILD_TIMEOUT_MS });
    writeFileSync(join(dir, "a.txt"), "x\n");
    for (const args of [
      ["add", "."],
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "a"],
    ]) {
      execFileSync("git", ["-C", dir, ...args], { env: childEnv(), timeout: CHILD_TIMEOUT_MS });
    }
    const head = execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], {
      env: childEnv(),
      encoding: "utf8",
      timeout: CHILD_TIMEOUT_MS,
    }).trim();
    return { dir, head };
  }
  const pass = (dir: string, script: string) => bash(dir, `. "${GATE_PASS}"; ${script}`);
  const ZERO = "0".repeat(40);

  it("作業ツリーが綺麗なら HEAD、汚れていれば空（＝記録しない）", () => {
    const { dir, head } = repo();
    expect(pass(dir, "gate_clean_head").stdout.trim()).toBe(head);
    writeFileSync(join(dir, "b.txt"), "y\n");
    expect(pass(dir, "gate_clean_head").stdout.trim()).toBe("");
  });

  it("送る全コミットが記録済みのときだけ通し、削除・別のコミット・空の入力は通さない", () => {
    const { dir, head } = repo();
    pass(dir, `gate_pass_record ${head}`);
    const covers = (input: string) =>
      pass(dir, `gate_pass_covers "$(printf '%s' '${input}')"`).status === 0 ? "通す" : "回す";
    expect(covers(`refs/heads/x ${head} refs/heads/x ${ZERO}`)).toBe("通す");
    expect(
      covers(`refs/heads/x ${head} refs/heads/x ${ZERO}\nrefs/heads/y ${"1".repeat(40)} refs/heads/y ${ZERO}`),
    ).toBe("回す");
    expect(covers(`(delete) ${ZERO} refs/heads/x ${head}`)).toBe("回す");
    expect(covers("")).toBe("回す");
  });

  it("記録は worktree ごとの git ディレクトリに置く（別の worktree の通過と取り違えない）", () => {
    const { dir } = repo();
    const wt = join(dir, ".claude", "worktrees", "1-a");
    execFileSync("git", ["-C", dir, "worktree", "add", "-q", "-b", "chore/1-a", wt], {
      env: childEnv(),
      timeout: CHILD_TIMEOUT_MS,
    });
    expect(pass(wt, "gate_pass_file").stdout.trim()).toBe(
      join(realpathSync(dir), ".git", "worktrees", "1-a", "gate-passed"),
    );
    expect(pass(dir, "gate_pass_file").stdout.trim()).toBe(join(realpathSync(dir), ".git", "gate-passed"));
  });
});
