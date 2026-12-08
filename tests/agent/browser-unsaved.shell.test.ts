/**
 * 保存まで押させる Stop フックを、settings.json と同じ入口（run.sh → stop.ts）で流す。判定の表は browser-unsaved.test.ts。
 * 持ち主は子孫を持たないプロセスに固定する（閉じ忘れ・立てっぱなしの判定を混ぜない）。順番を見る1件だけ自分を持ち主にする。
 */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "../../lib/testing/child-env.ts";
import { ROOT } from "./helpers.ts";

const BASE = realpathSync(mkdtempSync(join(tmpdir(), "motteku-unsaved-")));
const started: ChildProcess[] = [];
afterAll(() => {
  for (const p of started) p.kill("SIGKILL");
  rmSync(BASE, { recursive: true, force: true });
});

const prompt = (text: string) => ({ type: "user", message: { content: text } });
const tool = (name: string, input: Record<string, unknown>) => ({
  type: "assistant",
  message: { content: [{ type: "tool_use", name: `mcp__playwright__${name}`, input }] },
});
const LOCAL = tool("browser_navigate", { url: "http://localhost:5173/" });

let n = 0;
function transcript(entries: readonly unknown[], padding = 0): string {
  const path = join(BASE, `t${++n}.jsonl`);
  const pad =
    padding > 0
      ? `${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "x".repeat(padding) }] } })}\n`
      : "";
  const [first, ...rest] = entries.map((e) => `${JSON.stringify(e)}\n`);
  // 詰め物は最初の行の後ろに置く（人の発言が末尾の窓から外れる形を作る）。
  writeFileSync(path, `${first ?? ""}${pad}${rest.join("")}`);
  return path;
}

/** 持ち主の代わり（子孫を持たないプロセス）。並行するテストの偽のブラウザや、手元の本物を数えないため。 */
const stranger = spawn("sleep", ["30"], { stdio: "ignore", env: childEnv() });
started.push(stranger);

function stop(path: string, extra: Record<string, unknown> = {}, env: Record<string, string> = {}): string {
  const r = spawnSync(join(ROOT, ".claude", "hooks", "run.sh"), ["stop.ts"], {
    input: JSON.stringify({ transcript_path: path, stop_hook_active: false, ...extra }),
    encoding: "utf8",
    env: childEnv({ CLAUDE_PROJECT_DIR: ROOT, CLAUDE_BROWSER_OWNER_PID: String(stranger.pid), ...env }),
    timeout: CHILD_TIMEOUT_MS,
  });
  expect(r.status).toBe(0);
  return r.stdout;
}

describe("保存まで押させる Stop フック（入口）", () => {
  const cancelled = [
    prompt("デバッグして"),
    LOCAL,
    tool("browser_click", { element: "削除" }),
    tool("browser_click", { element: "キャンセル" }),
  ];

  it("キャンセルで閉じただけなら block を返し、回数を名指しする", () => {
    const out = JSON.parse(stop(transcript(cancelled))) as { decision: string; reason: string };
    expect(out.decision).toBe("block");
    expect(out.reason).toContain("1 回");
    expect(out.reason).toContain("pnpm db:reset");
  });

  it("押し切っていれば黙る", () => {
    expect(stop(transcript([prompt("デバッグして"), LOCAL, tool("browser_click", { element: "作る" })]))).toBe("");
  });

  it("止めた後の続き（2回目）・Codex・transcript が読めないときは黙る", () => {
    const t = transcript(cancelled);
    expect(stop(t, { stop_hook_active: true })).toBe("");
    expect(stop(t, {}, { HOOK_CLIENT: "codex" })).toBe("");
    expect(stop(join(BASE, "none.jsonl"))).toBe("");
  });

  it("末尾の窓より長いターンでも、全体を読んで判定する", () => {
    const big = 1024 * 1024 + 1000;
    expect(stop(transcript(cancelled, big))).toContain('"block"');
    expect(stop(transcript([prompt("押して"), LOCAL, tool("browser_click", { element: "作る" }), LOCAL], big))).toBe(
      "",
    );
  });

  it("末尾の窓でこのターンに使っていないと分かれば黙る（前のターンの分は見ない）", () => {
    const t = transcript([
      ...cancelled,
      prompt("押せない理由はこう"),
      { type: "assistant", message: { content: [{ type: "text", text: "了解" }] } },
    ]);
    expect(stop(t)).toBe("");
  });

  it("閉じ忘れのブラウザにも当たるときは、押し直しを先に並べて1回で言う", async () => {
    // 偽のブラウザ（browser.shell.test.ts と同じ作り方。実際に付く名前のプロファイル）。
    const profile = join(BASE, "ms-playwright-mcp", "mcp-chromium-headless-shell-deadbee");
    const p = spawn(
      process.execPath,
      ["-e", "setTimeout(() => {}, 30_000)", "--", "--headless", `--user-data-dir=${profile}`],
      { stdio: "ignore", env: childEnv() },
    );
    started.push(p);
    await new Promise((resolve) => p.once("spawn", resolve));
    const out = stop(transcript(cancelled), {}, { CLAUDE_BROWSER_OWNER_PID: String(process.pid) });
    const { reason } = JSON.parse(out) as { reason: string };
    expect(reason.indexOf("pnpm db:reset")).toBeGreaterThan(-1);
    expect(reason.indexOf("browser_close")).toBeGreaterThan(reason.indexOf("pnpm db:reset"));
  });
});
