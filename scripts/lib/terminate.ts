/** プロセスを PID で止める手順の1箇所（掃除口 scripts/mcp-reap.ts と止める口 scripts/dev-stop.ts が読む）。 */
import { setTimeout as sleep } from "node:timers/promises";
import { isRunning } from "./mcp-browser.ts";

/** TERM して、5秒待っても残っていれば KILL する。KILL した PID を返す。 */
export async function terminate(pids: readonly number[]): Promise<number[]> {
  for (const pid of pids) if (isRunning(pid)) process.kill(pid, "SIGTERM");
  for (let i = 0; i < 10 && pids.some(isRunning); i++) await sleep(500);
  const left = pids.filter(isRunning);
  for (const pid of left) process.kill(pid, "SIGKILL");
  return left;
}
