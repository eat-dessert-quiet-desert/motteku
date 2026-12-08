/**
 * 保存まで押させる Stop フックを、settings.json と同じ入口（run.sh → stop.ts）で流す。判定の表は browser-unsaved.test.ts。
 * 持ち主は子孫を持たないプロセスに固定する（閉じ忘れ・立てっぱなしの判定を混ぜない）。順番を見る1件だけ自分を持ち主にする。
 */
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { fakeBrowserIn, killStarted, MINE, stopHook, stranger } from "./stop-helpers.ts";

const BASE = realpathSync(mkdtempSync(join(tmpdir(), "motteku-unsaved-")));
afterAll(() => {
  killStarted();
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

/** 既定の持ち主は子孫を持たないプロセス（並行するテストの偽のブラウザや、手元の本物を数えないため）。 */
const OTHER = { CLAUDE_BROWSER_OWNER_PID: String(stranger()) };

const stop = (path: string, extra: Record<string, unknown> = {}, env: Record<string, string> = {}) =>
  stopHook({ transcript_path: path, stop_hook_active: false, ...extra }, { ...OTHER, ...env });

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
    await fakeBrowserIn(BASE, "deadbee");
    const out = stop(transcript(cancelled), {}, MINE);
    const { reason } = JSON.parse(out) as { reason: string };
    expect(reason.indexOf("pnpm db:reset")).toBeGreaterThan(-1);
    expect(reason.indexOf("browser_close")).toBeGreaterThan(reason.indexOf("pnpm db:reset"));
  });
});
