/**
 * Stop のフックの入口。保存まで押していない画面確認（stop/browser-unsaved.ts）と、閉じ忘れのブラウザ（stop/browser-left-open.ts）。
 * 両方に当たるときは押し直しを先に言う（押すにはブラウザが要る。閉じ忘れは次のターンで言う）。
 *
 * 作法（pre-tool-use.ts と同じ）: 判定できないとき（入力が壊れている・transcript が読めない）は何も出さずに終わる。
 * 終了コードは常に 0。`stop_hook_active` が true（止めた後の続き）なら必ず素通りする。
 * Codex（`HOOK_CLIENT=codex`）では素通りする。`claude` プロセスと transcript の形を前提にしているため。
 *
 * テスト用の差し込み口: `CLAUDE_BROWSER_OWNER_PID`（自分の `claude` の代わり）・`CLAUDE_BROWSER_IDLE_MINUTES`。
 */
import { readFileSync } from "node:fs";
import { parseJson, toJsonObject } from "../../lib/json.ts";

async function main(): Promise<string | undefined> {
  if (process.env["HOOK_CLIENT"] === "codex") return undefined;
  const input = toJsonObject(parseJson(readFileSync(0, "utf8")));
  if (input["stop_hook_active"] === true) return undefined;
  const transcript = input["transcript_path"];
  if (typeof transcript !== "string" || transcript === "") return undefined;

  const unsaved = (await import("./stop/browser-unsaved.ts")).browserUnsaved(transcript);
  if (unsaved !== undefined) return JSON.stringify({ decision: "block", reason: unsaved });

  const { ownerClaude, processTable } = await import("../../scripts/lib/mcp-browser.ts");
  const left = await import("./stop/browser-left-open.ts");
  const table = processTable();
  const override = Number(process.env["CLAUDE_BROWSER_OWNER_PID"] ?? "");
  const owner = override > 0 ? override : ownerClaude(table, process.pid);
  if (owner === undefined) return undefined;
  const idle = Number(process.env["CLAUDE_BROWSER_IDLE_MINUTES"] || left.IDLE_MINUTES);
  const reason = left.browserLeftOpen({
    table,
    owner,
    lastUse: left.lastPlaywrightUse(left.transcriptTail(transcript)),
    now: Date.now(),
    idleMinutes: Number.isFinite(idle) ? idle : left.IDLE_MINUTES,
  });
  return reason === undefined ? undefined : JSON.stringify({ decision: "block", reason });
}

main().then(
  (out) => {
    if (out !== undefined) process.stdout.write(out);
  },
  () => undefined,
);
