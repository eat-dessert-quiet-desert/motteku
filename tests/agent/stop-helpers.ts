/**
 * Stop フック（run.sh → stop.ts）を子プロセスで流すテストの共通部品。
 * 閉じ忘れのブラウザ（browser.shell.test.ts）と立てっぱなしの dev サーバー（dev-server.shell.test.ts）が同じ入口と、
 * 同じ「黙る条件」を確かめるので、ここに1つだけ置く。
 */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "../../lib/testing/child-env.ts";
import { ROOT } from "./helpers.ts";

/** テストが立てたプロセス。`afterAll(killStarted)` で片づける。 */
const started: ChildProcess[] = [];

/** 立てたプロセスを片づけの対象に入れる。 */
export function track(p: ChildProcess): ChildProcess {
  started.push(p);
  return p;
}

export function killStarted(): void {
  for (const p of started) p.kill("SIGKILL");
}

/** 自分の子孫でない、持ち主の代わりのプロセス。 */
export function stranger(): number {
  const p = track(spawn("sleep", ["30"], { stdio: "ignore", env: childEnv() }));
  if (p.pid === undefined) throw new Error("プロセスが立たなかった");
  return p.pid;
}

/**
 * 偽のブラウザ（自分＝テストのプロセスの子）。シェルを通さず Node を立て、`--` の後ろに引数を並べて
 * `ps` の args に本物と同じ `--user-data-dir=…` を出す。プロファイルは `base` の下に、実際に付く名前で作る。
 */
export async function fakeBrowserIn(base: string, hash: string): Promise<number> {
  const profile = join(base, "ms-playwright-mcp", `mcp-chromium-headless-shell-${hash}`);
  const p = track(
    spawn(process.execPath, ["-e", "setTimeout(() => {}, 30_000)", "--", "--headless", `--user-data-dir=${profile}`], {
      stdio: "ignore",
      env: childEnv(),
    }),
  );
  await new Promise((resolve) => p.once("spawn", resolve));
  if (p.pid === undefined) throw new Error("偽のブラウザが立たなかった");
  return p.pid;
}

/** Stop のフックを、settings.json と同じ入口（run.sh）で1回流す。 */
export function stopHook(input: unknown, env: Record<string, string>): string {
  const r = spawnSync(join(ROOT, ".claude", "hooks", "run.sh"), ["stop.ts"], {
    input: JSON.stringify(input),
    encoding: "utf8",
    env: childEnv({ CLAUDE_PROJECT_DIR: ROOT, ...env }),
    timeout: CHILD_TIMEOUT_MS,
  });
  expect(r.status).toBe(0);
  return r.stdout;
}

/** 自分（テストのプロセス）を持ち主の `claude` の代わりにする env。 */
export const MINE = { CLAUDE_BROWSER_OWNER_PID: String(process.pid) };

/**
 * 残っているものがあっても Stop フックが黙る条件。`transcript` は空の transcript、`dir` は一時ディレクトリ。
 * 止めた後の続き・Codex・transcript が読めない・他人のものだけ・直近に Playwright を使った。
 */
export function expectStopHookSilent(transcript: string, dir: string): void {
  const input = { transcript_path: transcript, stop_hook_active: false };
  expect(stopHook({ ...input, stop_hook_active: true }, MINE), "止めた後の続き").toBe("");
  expect(stopHook(input, { ...MINE, HOOK_CLIENT: "codex" }), "Codex").toBe("");
  expect(stopHook({ ...input, transcript_path: join(dir, "none.jsonl") }, MINE), "transcript が読めない").toBe("");
  expect(stopHook(input, { CLAUDE_BROWSER_OWNER_PID: String(stranger()) }), "他人のものだけ").toBe("");

  const recent = join(dir, "recent.jsonl");
  const use = { type: "tool_use", name: "mcp__playwright__browser_navigate", input: {} };
  writeFileSync(
    recent,
    `${JSON.stringify({ type: "assistant", timestamp: new Date().toISOString(), message: { content: [use] } })}\n`,
  );
  expect(stopHook({ ...input, transcript_path: recent }, MINE), "直近に Playwright を使った").toBe("");
}
