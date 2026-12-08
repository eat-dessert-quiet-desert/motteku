/**
 * 立てっぱなしの Stop フック（run.sh → stop.ts）と止める口（scripts/dev-stop.ts）を、偽の dev サーバーを立てて子プロセスで流す。
 * 偽の dev サーバーは `pnpm dev` で実際に付く姿（`node <作業場所>/node_modules/vite/bin/vite.js dev`・cwd は作業場所）で作る。
 * 照合の表は dev-server.test.ts。
 */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "../../lib/testing/child-env.ts";
import { isRunning } from "../../scripts/lib/mcp-browser.ts";
import { ROOT } from "./helpers.ts";

const BASE = realpathSync(mkdtempSync(join(tmpdir(), "motteku-dev-")));
const WORKSPACE = join(BASE, "workspace");
const ELSEWHERE = join(BASE, "elsewhere");
const TRANSCRIPT = join(BASE, "transcript.jsonl");
writeFileSync(TRANSCRIPT, "");

const started: ChildProcess[] = [];
/** 孫として立てたもの（PID で止める）。 */
const killLater: number[] = [];
afterAll(() => {
  for (const p of started) p.kill("SIGKILL");
  for (const pid of killLater) if (isRunning(pid)) process.kill(pid, "SIGKILL");
  rmSync(BASE, { recursive: true, force: true });
});

/** 偽の vite の入口（30秒で自分から終わる）を `dir` に置く。 */
function devServerScript(dir: string): string {
  const bin = join(dir, "node_modules", "vite", "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "vite.js"), "setTimeout(() => {}, 30_000);\n");
  return join(bin, "vite.js");
}

/** 偽の dev サーバー（自分＝テストのプロセスの子）。`dir` を作業場所として立てる。 */
async function fakeDevServer(dir: string): Promise<number> {
  const p = spawn(process.execPath, [devServerScript(dir), "dev"], { cwd: dir, stdio: "ignore", env: childEnv() });
  started.push(p);
  await new Promise((resolve) => p.once("spawn", resolve));
  if (p.pid === undefined) throw new Error("偽の dev サーバーが立たなかった");
  return p.pid;
}

/**
 * 別のセッションが立てた偽の dev サーバー。Node を `claude` という名前で起こし（`ps` の comm が `claude` になる）、
 * その子として立てる。持ち主の見分け（いちばん近い `claude`）が、テストを流している場所に左右されない。
 */
async function otherSessionDevServer(dir: string): Promise<number> {
  const claude = join(BASE, "bin", "claude");
  mkdirSync(join(BASE, "bin"), { recursive: true });
  if (!existsSync(claude)) symlinkSync(process.execPath, claude);
  const script = devServerScript(dir);
  const session = spawn(
    claude,
    [
      "-e",
      "const c = require('node:child_process').spawn(process.execPath, [process.argv[1], 'dev'], { cwd: process.argv[2], stdio: 'ignore' });" +
        "console.log(c.pid); setTimeout(() => {}, 30_000); process.on('SIGTERM', () => { c.kill('SIGKILL'); process.exit(0); });",
      script,
      dir,
    ],
    { stdio: ["ignore", "pipe", "ignore"], env: childEnv() },
  );
  started.push(session);
  const pid = await new Promise<number>((resolve) => session.stdout.once("data", (d: Buffer) => resolve(Number(d))));
  killLater.push(pid);
  return pid;
}

/** 自分の子孫でない、持ち主の代わりのプロセス。 */
function stranger(): number {
  const p = spawn("sleep", ["30"], { stdio: "ignore", env: childEnv() });
  started.push(p);
  if (p.pid === undefined) throw new Error("プロセスが立たなかった");
  return p.pid;
}

function stopHook(input: unknown, env: Record<string, string>): string {
  const r = spawnSync(join(ROOT, ".claude", "hooks", "run.sh"), ["stop.ts"], {
    input: JSON.stringify(input),
    encoding: "utf8",
    env: childEnv({ CLAUDE_PROJECT_DIR: ROOT, ...env }),
    timeout: CHILD_TIMEOUT_MS,
  });
  expect(r.status).toBe(0);
  return r.stdout;
}

function devStop(args: string[], owner: number): string {
  const r = spawnSync(process.execPath, [join(ROOT, "scripts", "dev-stop.ts"), ...args], {
    encoding: "utf8",
    env: childEnv({ CLAUDE_BROWSER_OWNER_PID: String(owner), DEV_STOP_ROOT: WORKSPACE }),
    timeout: CHILD_TIMEOUT_MS,
  });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout;
}

describe("立てっぱなしの Stop フック", () => {
  const input = { transcript_path: TRANSCRIPT, stop_hook_active: false };
  const mine = { CLAUDE_BROWSER_OWNER_PID: String(process.pid) };

  it("自分の子孫の dev サーバーが動いていれば、画面の確認をしていなくても1回止める", async () => {
    await fakeDevServer(WORKSPACE);
    const out = JSON.parse(stopHook(input, mine)) as { decision: string; reason: string };
    expect(out.decision).toBe("block");
    expect(out.reason).toContain("pnpm dev:stop");
    expect(out.reason).toContain(`立てた場所: ${WORKSPACE}。`);
  });

  it("止めた後の続き・Codex・transcript が読めない・他人の dev サーバーだけ、では黙る", async () => {
    await fakeDevServer(WORKSPACE);
    expect(stopHook({ ...input, stop_hook_active: true }, mine)).toBe("");
    expect(stopHook(input, { ...mine, HOOK_CLIENT: "codex" })).toBe("");
    expect(stopHook({ ...input, transcript_path: join(BASE, "none.jsonl") }, mine)).toBe("");
    expect(stopHook(input, { CLAUDE_BROWSER_OWNER_PID: String(stranger()) })).toBe("");
  });

  it("直近に Playwright を使っていれば黙る", async () => {
    await fakeDevServer(WORKSPACE);
    const recent = join(BASE, "recent.jsonl");
    const use = { type: "tool_use", name: "mcp__playwright__browser_navigate", input: {} };
    writeFileSync(
      recent,
      `${JSON.stringify({ type: "assistant", timestamp: new Date().toISOString(), message: { content: [use] } })}\n`,
    );
    expect(stopHook({ ...input, transcript_path: recent }, mine)).toBe("");
  });
});

describe("止める口（pnpm dev:stop）", () => {
  it("--dry-run は、この作業場所の自分の dev サーバーだけを挙げて止めない", async () => {
    const target = await fakeDevServer(WORKSPACE);
    const other = await fakeDevServer(ELSEWHERE);
    const out = devStop(["--dry-run"], process.pid);
    expect(out).toContain(`対象 ${target}（`);
    expect(out).toContain(`cwd は ${WORKSPACE}`);
    expect(out).not.toContain(String(other));
    expect(out).toMatch(/他の作業場所の \d+ 本には触っていない/);
    expect(isRunning(target)).toBe(true);
  });

  it("同じ作業場所でも別のセッションが立てたものは残し、--all なら対象にする", async () => {
    const target = await otherSessionDevServer(WORKSPACE);
    expect(devStop(["--dry-run"], stranger())).toContain(`${target} はこのセッションが立てたものではない`);
    expect(devStop(["--dry-run", "--all"], stranger())).toContain(`対象 ${target}（`);
    expect(isRunning(target)).toBe(true);
  });

  it("対象を TERM で止め、別の作業場所のものは動いたまま", async () => {
    const target = await fakeDevServer(WORKSPACE);
    const other = await fakeDevServer(ELSEWHERE);
    expect(devStop([], process.pid)).toMatch(/本の dev サーバーを止めた/);
    expect(isRunning(target)).toBe(false);
    expect(isRunning(other)).toBe(true);
  });

  it("知らないオプションは何もせずに終了コード 2", () => {
    const r = spawnSync(process.execPath, [join(ROOT, "scripts", "dev-stop.ts"), "--dryrun"], {
      encoding: "utf8",
      env: childEnv(),
      timeout: CHILD_TIMEOUT_MS,
    });
    expect(r.status).toBe(2);
  });
});
