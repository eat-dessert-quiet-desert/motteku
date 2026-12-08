/**
 * 閉じ忘れの Stop フック（run.sh → stop.ts）と掃除口（scripts/mcp-reap.ts）を、偽のブラウザを立てて子プロセスで流す。
 * 偽のブラウザは、使っている設定で実際に付く名前（`mcp-chromium-headless-shell-<hash>`）のプロファイルで作る。
 * 照合の表は browser.test.ts。
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "../../lib/testing/child-env.ts";
import { isRunning, workspaceHash } from "../../scripts/lib/mcp-browser.ts";
import { ROOT } from "./helpers.ts";
import { expectStopHookSilent, killStarted, MINE, stopHook, stranger, track } from "./stop-helpers.ts";

const BASE = realpathSync(mkdtempSync(join(tmpdir(), "motteku-browser-")));
const WORKSPACE = join(BASE, "workspace");
const HASH = workspaceHash(WORKSPACE);
const TRANSCRIPT = join(BASE, "transcript.jsonl");
writeFileSync(TRANSCRIPT, "");

afterAll(() => {
  killStarted();
  rmSync(BASE, { recursive: true, force: true });
});

/**
 * 偽のブラウザ（自分＝テストのプロセスの子）。シェルを通さず Node を立て、`--` の後ろに引数を並べて
 * `ps` の args に本物と同じ `--user-data-dir=…` を出す。
 */
async function fakeBrowser(hash: string): Promise<number> {
  const profile = join(BASE, "ms-playwright-mcp", `mcp-chromium-headless-shell-${hash}`);
  const p = spawn(
    process.execPath,
    ["-e", "setTimeout(() => {}, 30_000)", "--", "--headless", `--user-data-dir=${profile}`],
    { stdio: "ignore", env: childEnv() },
  );
  track(p);
  await new Promise((resolve) => p.once("spawn", resolve));
  if (p.pid === undefined) throw new Error("偽のブラウザが立たなかった");
  return p.pid;
}

function reap(args: string[], owner: number): string {
  const r = spawnSync(process.execPath, [join(ROOT, "scripts", "mcp-reap.ts"), ...args], {
    encoding: "utf8",
    env: childEnv({ CLAUDE_BROWSER_OWNER_PID: String(owner), MCP_REAP_ROOT: WORKSPACE }),
    timeout: CHILD_TIMEOUT_MS,
  });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout;
}

describe("閉じ忘れの Stop フック", () => {
  it("自分の子孫のブラウザが開いていて、Playwright をしばらく使っていなければ1回止める", async () => {
    await fakeBrowser("deadbee");
    const out = JSON.parse(stopHook({ transcript_path: TRANSCRIPT, stop_hook_active: false }, MINE)) as {
      decision: string;
      reason: string;
    };
    expect(out.decision).toBe("block");
    expect(out.reason).toContain("browser_close");
  });

  it("止めた後の続き・Codex・transcript が読めない・他人のブラウザだけ・直近に Playwright を使った、では黙る", async () => {
    await fakeBrowser("deadbee");
    expectStopHookSilent(TRANSCRIPT, BASE);
  });
});

describe("掃除口（pnpm mcp:reap --browsers）", () => {
  it("--dry-run は、この作業場所のプロファイルの他人のブラウザだけを挙げる", async () => {
    const target = await fakeBrowser(HASH);
    const other = await fakeBrowser("0000000");
    const out = reap(["--browsers", "--dry-run", "--minutes", "0"], stranger());
    expect(out).toContain(`対象 ${target}（`);
    expect(out).toContain(`mcp-chromium-headless-shell-${HASH}`);
    expect(out).not.toContain(String(other));
    expect(isRunning(target)).toBe(true);
  });

  it("自分のセッションのものは落とさず browser_close へ案内し、開いたばかりのものは残す", async () => {
    const target = await fakeBrowser(HASH);
    expect(reap(["--browsers", "--minutes", "0"], process.pid)).toContain(`${target} はこのセッション自身のブラウザ`);
    expect(reap(["--browsers", "--minutes", "30"], stranger())).toContain(`${target} は 0 分前に開いたばかり`);
    expect(isRunning(target)).toBe(true);
  });

  it("対象を TERM で閉じる", async () => {
    const target = await fakeBrowser(HASH);
    expect(reap(["--browsers", "--minutes", "0"], stranger())).toMatch(/件のブラウザを閉じた/);
    await new Promise((r) => setTimeout(r, 100));
    expect(isRunning(target)).toBe(false);
  });

  it("知らないオプションは何もせずに終了コード 2", () => {
    const r = spawnSync(process.execPath, [join(ROOT, "scripts", "mcp-reap.ts"), "--browser"], {
      encoding: "utf8",
      env: childEnv(),
      timeout: CHILD_TIMEOUT_MS,
    });
    expect(r.status).toBe(2);
  });
});
