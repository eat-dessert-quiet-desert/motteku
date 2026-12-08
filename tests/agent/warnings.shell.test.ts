/**
 * 警告の段を、settings.json と同じ入口（run.sh → pre-tool-use.ts）で子プロセスとして流して確かめる。
 * 当たる例・素通りする例の表は warnings.test.ts。
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { WARNING_LOG } from "../../.claude/hooks/lib/warnings.ts";
import { hookOutput, runHook } from "./helpers.ts";

// 記録が手元のリポジトリの .git に混ざらないよう、作業場所は模したクローンにする。
const CLONE = realpathSync(mkdtempSync(join(tmpdir(), "motteku-warnings-shell-")));
mkdirSync(join(CLONE, ".git"));
afterAll(() => rmSync(CLONE, { recursive: true, force: true }));

describe("入口（run.sh → pre-tool-use.ts）の警告", () => {
  const bash = (command: string) => ({ tool_name: "Bash", tool_input: { command }, cwd: CLONE });
  const log = join(CLONE, ".git", WARNING_LOG);

  it("当たらないコマンドでは何も出さず、記録もしない", () => {
    expect(runHook(bash("pnpm typecheck"))).toEqual({ stdout: "", status: 0 });
    expect(existsSync(log)).toBe(false);
  });

  it("tsc の直叩きは止めずに文を載せ、当たるたびに1行残す", () => {
    for (const count of [1, 2]) {
      const { stdout, status } = runHook(bash("pnpm exec tsc --noEmit"));
      expect(status).toBe(0);
      const out = hookOutput(stdout).hookSpecificOutput;
      expect(out?.permissionDecision).toBeUndefined();
      expect(out?.additionalContext).toContain("pnpm typecheck");
      const lines = readFileSync(log, "utf8").trimEnd().split("\n");
      expect(lines).toHaveLength(count);
      expect(lines.at(-1)?.split("\t").slice(1)).toEqual(["direct-tsc", CLONE.split("/").pop()]);
    }
  });
});
