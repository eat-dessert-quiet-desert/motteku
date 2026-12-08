/**
 * 立てっぱなしの dev サーバー（仕様 playwright の PW14）の純粋な部分: 照合・立てっぱなしの判定・設定と指示書の形。
 * プロセスを起こして確かめるものは dev-server.shell.test.ts。
 */
import { describe, expect, it } from "vitest";
import { devServerLeftRunning } from "../../.claude/hooks/stop/dev-server-left-running.ts";
import { devServerGroup, devServers, isDevServer, isInWorkspace } from "../../scripts/lib/dev-server.ts";
import type { Proc } from "../../scripts/lib/mcp-browser.ts";
import { read } from "./helpers.ts";

/** `pnpm dev` で実際に付く姿: sh のシムと Node 本体が同じ引数を持つ。 */
const VITE = "/opt/repo/node_modules/.bin/../vite/bin/vite.js dev";
const SHIM = `/bin/sh /opt/repo/node_modules/.bin/node ${VITE}`;
const NODE = `/opt/repo/node_modules/.bin/../node/bin/node ${VITE}`;

describe("dev サーバーの照合（見張りと止める口が共有）", () => {
  it("実際に付く姿（シムと本体）と、サブコマンドを省いた形に当たる", () => {
    for (const args of [SHIM, NODE, "vite dev", "node /x/node_modules/.bin/vite", "vite --port 3000", "vite serve"])
      expect(isDevServer(args), args).toBe(true);
  });

  it("build・preview・vitest・pnpm 自身・引数に語が出るだけのものには当たらない", () => {
    for (const args of [
      "node /opt/repo/node_modules/vite/bin/vite.js build --mode local-build",
      "node /opt/repo/node_modules/vite/bin/vite.js preview",
      "node /opt/repo/node_modules/vitest/vitest.mjs run",
      "node /opt/pnpm/bin/pnpm.cjs dev",
      "grep -rn vite dev",
      "node scripts/dev-stop.ts",
      "/opt/repo/node_modules/@cloudflare/workerd-darwin-arm64/bin/workerd serve --binary",
      "",
    ])
      expect(isDevServer(args), args).toBe(false);
  });

  it("作業場所の中かは、本体から見た別の worktree を除いて見る", () => {
    expect(isInWorkspace("/opt/repo", "/opt/repo")).toBe(true);
    expect(isInWorkspace("/opt/repo/app", "/opt/repo")).toBe(true);
    expect(isInWorkspace("/opt/repo/.claude/worktrees/1-a", "/opt/repo")).toBe(false);
    expect(isInWorkspace("/opt/repo/.claude/worktrees/1-a", "/opt/repo/.claude/worktrees/1-a")).toBe(true);
    expect(isInWorkspace("/opt/repo-2", "/opt/repo")).toBe(false);
  });
});

/** エディタ拡張の形: 拡張ホスト（10）の下に claude が2つ（20 と 30）。どちらも dev サーバーを立てている。 */
const proc = (pid: number, ppid: number, comm: string, args = comm): Proc => ({ pid, ppid, minutes: 60, comm, args });
const TABLE: Proc[] = [
  proc(10, 1, "/Applications/Code Helper (Plugin)"),
  proc(20, 10, "/x/native-binary/claude"),
  proc(21, 20, "/bin/zsh"),
  proc(22, 21, "node", "node /opt/pnpm/bin/pnpm.cjs dev"),
  proc(23, 22, "/bin/sh", SHIM),
  proc(24, 23, "node", NODE),
  proc(25, 24, "workerd", "/opt/repo/node_modules/@cloudflare/workerd-darwin-arm64/bin/workerd serve --binary"),
  proc(30, 10, "/x/native-binary/claude"),
  proc(31, 30, "node", NODE.replaceAll("/opt/repo", "/opt/other")),
];

describe("dev サーバーの数え方", () => {
  it("シムと本体は1本に数え、1本ぶんのプロセスに workerd まで入れる", () => {
    expect(devServers(TABLE).map((p) => p.pid)).toEqual([23, 31]);
    expect(devServerGroup(TABLE, 23).map((p) => p.pid)).toEqual([23, 24, 25]);
  });
});

describe("立てっぱなしの判定", () => {
  const NOW = Date.parse("2026-12-04T10:00:00Z");
  const base = { table: TABLE, owner: 20, now: NOW, idleMinutes: 10 };

  it("画面の確認をしていないセッションでも、自分の dev サーバーが残っていれば止める", () => {
    const reason = devServerLeftRunning({ ...base, lastUse: undefined, cwdOf: (pid) => `/opt/tree-${pid}` });
    expect(reason).toContain("立てた場所: /opt/tree-23。");
    expect(reason).toMatch(/1 本動いたまま[\s\S]*画面の確認をしていない/);
    for (const word of ["`pnpm dev:stop`", "URL は文字列で渡せば足り", "1回しか出ない", "`pkill` は使わない"])
      expect(reason, word).toContain(word);
  });

  it("最後の画面の確認からしきい値を過ぎていれば止め、直近なら黙る", () => {
    expect(devServerLeftRunning({ ...base, lastUse: NOW - 20 * 60_000 })).toMatch(/10 分以上/);
    expect(devServerLeftRunning({ ...base, lastUse: NOW - 5 * 60_000 })).toBeUndefined();
  });

  it("他のセッションの dev サーバーだけなら黙る", () => {
    const others = TABLE.filter((p) => ![23, 24, 25].includes(p.pid));
    expect(devServerLeftRunning({ ...base, table: others, lastUse: undefined })).toBeUndefined();
    expect(devServerLeftRunning({ ...base, owner: 1030, lastUse: undefined })).toBeUndefined();
  });
});

describe("設定と指示書", () => {
  it("package.json に止める口の入口がある", () => {
    expect(read("package.json")).toContain('"dev:stop": "node scripts/dev-stop.ts"');
  });

  it("手順書と pkill の拒否文が止める口を案内する", () => {
    expect(read(".claude/skills/verify-ui/SKILL.md")).toContain("`pnpm dev:stop`");
    expect(read(".claude/hooks/checks/local-cleanup.ts")).toContain("`pnpm dev:stop`");
  });
});
