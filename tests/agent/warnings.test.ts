/**
 * 警告の段（.claude/hooks/checks/index.ts の WARNINGS）が、当たるものに当たり、当たってはいけないものを通すこと。
 * 止める判定（CHECKS）は hooks.test.ts。入口から回数が残るところまでは warnings.shell.test.ts。
 */
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHECKS, WARNINGS } from "../../.claude/hooks/checks/index.ts";
import { commandsOf } from "../../.claude/hooks/lib/shell.ts";
import { commonGitDir, recordWarning, WARNING_LOG } from "../../.claude/hooks/lib/warnings.ts";

// 本体のクローン（.git がディレクトリ）と、その中の worktree（.git がファイル。commondir で本体を指す）を模した場所。
const BASE = realpathSync(mkdtempSync(join(tmpdir(), "motteku-warnings-")));
const MAIN = join(BASE, "main");
const TREE = join(MAIN, ".claude", "worktrees", "1-x");
mkdirSync(join(MAIN, ".git", "worktrees", "1-x"), { recursive: true });
mkdirSync(join(TREE, "app"), { recursive: true });
writeFileSync(join(TREE, ".git"), `gitdir: ${MAIN}/.git/worktrees/1-x\n`);
writeFileSync(join(MAIN, ".git", "worktrees", "1-x", "commondir"), "../..\n");
afterAll(() => rmSync(BASE, { recursive: true, force: true }));

function run(checks: readonly (typeof CHECKS)[number][], command: string): string[] {
  const commands = commandsOf(command, TREE);
  if (commands === undefined) return [];
  return checks
    .map((check) => check({ tool: "Bash", toolInput: { command }, cwd: TREE, commands }))
    .filter((r) => r !== undefined);
}

const warned = (command: string) => run(Object.values(WARNINGS), command);

const MUST_WARN: readonly string[] = [
  // リポジトリ全体を見る tsc の直叩き
  "tsc",
  "tsc --noEmit",
  "tsc --noEmit --pretty false",
  "tsc -p .",
  "tsc --project tsconfig.json --noEmit",
  "tsc -b",
  "tsc6 --noEmit",
  "tsgo --noEmit",
  "pnpm exec tsc --noEmit",
  "pnpm -s exec tsc --noEmit",
  "pnpm --dir app exec tsc --noEmit",
  "pnpm tsc --noEmit",
  "npx tsc --noEmit",
  "npx --no-install tsc --noEmit",
  "npx -p typescript tsc --noEmit",
  "pnpx tsc",
  "bunx tsc --noEmit",
  "node_modules/.bin/tsc --noEmit",
  "./node_modules/.bin/tsc --noEmit",
  "pnpm exec ./node_modules/.bin/tsc",
  "pnpm lint && pnpm exec tsc --noEmit",
  "pnpm exec tsc --noEmit | head -20",
  "echo $(tsc --noEmit)",
  "bash -c 'tsc --noEmit'",
  "env NODE_OPTIONS=--max-old-space-size=4096 tsc --noEmit",
  "time tsc --noEmit",
  "cd app && tsc --noEmit",
];

const MUST_PASS: readonly string[] = [
  // 列に並ぶ口
  "pnpm typecheck",
  "pnpm run typecheck",
  "pnpm gate",
  "bash scripts/with-lock.sh sh -c 'vinext typegen >/dev/null && tsc --noEmit'",
  "scripts/with-lock.sh tsc --noEmit",
  // ファイルを指定した呼び出し
  "tsc --noEmit lib/time.ts",
  "pnpm exec tsc --noEmit --skipLibCheck scripts/x.mts app/page.tsx",
  "npx tsc a.js --allowJs --checkJs",
  "tsc @files.txt",
  // 型検査しない呼び出しと --watch
  "tsc --version",
  "tsc -v",
  "pnpm exec tsc --help",
  "tsc --all",
  "tsc --init",
  "tsc --showConfig",
  "tsc --showconfig -p .",
  "tsc --listFilesOnly",
  "tsc -b --clean",
  "tsc --noEmit --watch",
  "pnpm exec tsc -w",
  // 引用符の中・ヒアドキュメントの本文・検索語やパスに出るだけのもの
  'git commit -m "tsc --noEmit を警告にする"',
  'grep -rn "tsc --noEmit" package.json',
  "cat <<'EOF' > scratch/body.md\npnpm exec tsc --noEmit\nEOF",
  'echo "pnpm exec tsc --noEmit"',
  "ls node_modules/.bin/tsc",
  "which tsc",
  "cat node_modules/typescript-cli/bin/tsc",
  "pnpm why typescript-cli",
  "pnpm exec vitest run tests/tsc.test.ts",
  "pnpm exec eslint tsc",
  // 解析できない入力は素通り
  'tsc --noEmit "unterminated',
];

describe("警告を出すもの（MUST_WARN）", () => {
  it.each(MUST_WARN)("%s", (command) => {
    expect(warned(command)).toHaveLength(1);
    expect(warned(command)[0]).toContain("pnpm typecheck");
  });

  it.each(MUST_WARN)("止めはしない: %s", (command) => {
    expect(run(CHECKS, command)).toEqual([]);
  });
});

describe("警告を出さないもの（MUST_PASS）", () => {
  it.each(MUST_PASS)("%s", (command) => {
    expect(warned(command)).toEqual([]);
  });
});

describe("回数の記録", () => {
  const log = join(MAIN, ".git", WARNING_LOG);

  it("worktree からも本体からも、本体のクローンの .git に1行ずつ足す", () => {
    expect(commonGitDir(join(TREE, "app"))).toBe(join(MAIN, ".git"));
    expect(commonGitDir(MAIN)).toBe(join(MAIN, ".git"));
    recordWarning(join(TREE, "app"), "direct-tsc", new Date("2026-01-02T03:04:05.000Z"));
    recordWarning(MAIN, "direct-tsc", new Date("2026-01-02T03:04:06.000Z"));
    expect(readFileSync(log, "utf8")).toBe(
      "2026-01-02T03:04:05.000Z\tdirect-tsc\t1-x\n2026-01-02T03:04:06.000Z\tdirect-tsc\tmain\n",
    );
  });

  it("git の外・commondir が読めない worktree では黙って何もしない", () => {
    const outside = join(BASE, "outside");
    const broken = join(BASE, "broken");
    mkdirSync(outside);
    mkdirSync(broken);
    writeFileSync(join(broken, ".git"), `gitdir: ${BASE}/nowhere\n`);
    expect(commonGitDir(broken)).toBeUndefined();
    expect(() => recordWarning(outside, "direct-tsc")).not.toThrow();
    expect(() => recordWarning(broken, "direct-tsc")).not.toThrow();
  });
});
