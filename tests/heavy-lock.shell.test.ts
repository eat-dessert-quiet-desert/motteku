/**
 * 重い工程の順番待ち（scripts/lib/single-run.sh）をシェルごと起こして確かめる（docs/worktree.md）。
 *
 * ロックの置き場（TMPDIR）は一時ディレクトリにして、手元で走っている本物のゲートと取り合わない。
 */
import { spawn, spawnSync } from "node:child_process";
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
