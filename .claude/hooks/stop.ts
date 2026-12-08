/**
 * Stop のフックの入口。閉じ忘れのブラウザ（stop/browser-left-open.ts）と、立てっぱなしの dev サーバー（stop/dev-server-left-running.ts）。
 *
 * 作法（pre-tool-use.ts と同じ）: 判定できないとき（入力が壊れている・transcript が読めない）は何も出さずに終わる。
 * 終了コードは常に 0。`stop_hook_active` が true（止めた後の続き）なら必ず素通りする。
 * Codex（`HOOK_CLIENT=codex`）では素通りする。`claude` プロセスと transcript の形を前提にしているため。
 *
 * テスト用の差し込み口: `CLAUDE_BROWSER_OWNER_PID`（自分の `claude` の代わり）・`CLAUDE_BROWSER_IDLE_MINUTES`・`CLAUDE_DEV_IDLE_MINUTES`。
 */
import { readFileSync } from "node:fs";
import { parseJson, toJsonObject } from "../../lib/json.ts";

async function main(): Promise<string | undefined> {
  if (process.env["HOOK_CLIENT"] === "codex") return undefined;
  const input = toJsonObject(parseJson(readFileSync(0, "utf8")));
  if (input["stop_hook_active"] === true) return undefined;
  const transcript = input["transcript_path"];
  if (typeof transcript !== "string" || transcript === "") return undefined;

  const { ownerClaude, processTable } = await import("../../scripts/lib/mcp-browser.ts");
  const left = await import("./stop/browser-left-open.ts");
  const table = processTable();
  const override = Number(process.env["CLAUDE_BROWSER_OWNER_PID"] ?? "");
  const owner = override > 0 ? override : ownerClaude(table, process.pid);
  if (owner === undefined) return undefined;
  const idle = Number(process.env["CLAUDE_BROWSER_IDLE_MINUTES"] || left.IDLE_MINUTES);
  const lastUse = left.lastPlaywrightUse(left.transcriptTail(transcript));
  const now = Date.now();
  const browser = left.browserLeftOpen({
    table,
    owner,
    lastUse,
    now,
    idleMinutes: Number.isFinite(idle) ? idle : left.IDLE_MINUTES,
  });
  const dev = await import("./stop/dev-server-left-running.ts");
  const devIdle = Number(process.env["CLAUDE_DEV_IDLE_MINUTES"] || dev.DEV_IDLE_MINUTES);
  const server = dev.devServerLeftRunning({
    table,
    owner,
    lastUse,
    now,
    idleMinutes: Number.isFinite(devIdle) ? devIdle : dev.DEV_IDLE_MINUTES,
    cwdOf: (await import("../../scripts/lib/dev-server.ts")).cwdOf,
  });
  const reasons = [browser, server].filter((r) => r !== undefined);
  return reasons.length === 0 ? undefined : JSON.stringify({ decision: "block", reason: reasons.join("\n\n") });
}

main().then(
  (out) => {
    if (out !== undefined) process.stdout.write(out);
  },
  () => undefined,
);
