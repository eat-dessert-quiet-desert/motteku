/**
 * worktree の入口と重い工程の順番待ちが、決めた形で繋がっていることを固定する（docs/worktree.md）。
 * 中身の挙動は worktree.shell.test.ts・heavy-lock.shell.test.ts がシェルごと起こして確かめる。
 */
import { describe, expect, it } from "vitest";
import { readSource } from "../lib/testing/sources.ts";
import { HEAVY_NAME, needsHeavyLock } from "../scripts/lib/heavy-lock.ts";
import { settings } from "./agent/helpers.ts";

const pkg = JSON.parse(readSource("package.json")) as { scripts: Record<string, string> };
const commandLines = (rel: string) =>
  readSource(rel)
    .split("\n")
    .filter((l) => l.trim() !== "" && !l.trim().startsWith("#"));

describe("入口は作成スクリプト1本", () => {
  const hooks = settings().hooks;
  it.each([
    ["WorktreeCreate", "create.sh", 600],
    ["WorktreeRemove", "remove.sh", 120],
  ] as const)("%s は利用者のシェル経由で scripts/worktree/%s を呼ぶ", (event, script, timeout) => {
    const [entry] = hooks[event] ?? [];
    expect(entry?.hooks).toEqual([
      {
        type: "command",
        command: `"\${SHELL:-/bin/sh}" -c 'exec "$CLAUDE_PROJECT_DIR/scripts/worktree/${script}"'`,
        timeout,
      },
    ]);
  });

  it("手で叩く入口も同じスクリプトを呼ぶ", () => {
    expect(pkg.scripts["wt:new"]).toBe("bash scripts/worktree/create.sh");
    expect(pkg.scripts["wt:rm"]).toBe("bash scripts/worktree/remove.sh");
    expect(pkg.scripts["wt:prune"]).toBe("bash scripts/worktree/prune.sh");
    expect(pkg.scripts["wt:setup"]).toBe("bash scripts/worktree/setup.sh");
  });

  it("git worktree add を allow に置かず、Codex にも入口のスクリプトで作らせる", () => {
    expect(settings().permissions.allow).not.toContain("Bash(git worktree add *)");
    expect(readSource(".codex/config.toml")).toContain("`pnpm wt:new <name>`");
  });
});

describe("片づけは臆病に", () => {
  it("git worktree remove に --force を付けない", () => {
    for (const rel of ["scripts/worktree/remove.sh", "scripts/worktree/prune.sh"]) {
      expect(
        commandLines(rel).filter((l) => /worktree remove/.test(l) && /--force/.test(l)),
        rel,
      ).toEqual([]);
    }
  });

  it("手元の D1 の置き場（persistState）を作業場所の外へ向けない", () => {
    expect(readSource("vite.config.ts")).not.toContain("persistState");
  });

  it("pull の後の片づけは本体だけで、裏で走らせる", () => {
    const hook = readSource(".husky/post-merge");
    expect(hook).toMatch(/--git-dir\)" = "\$common" \] \|\| exit 0/);
    expect(hook).toMatch(/>"\$common\/wt-prune\.log" 2>&1 <\/dev\/null &/);
  });
});

describe("重い工程の順番待ち", () => {
  it("ロックの名前は single-run.sh の1箇所で決める", () => {
    expect(HEAVY_NAME).toBe("motteku-heavy");
  });

  it.each(["build", "typecheck", "lint", "format:check"])("pnpm %s は with-lock.sh で並ぶ", (name) => {
    expect(pkg.scripts[name]).toMatch(/^bash scripts\/with-lock\.sh /);
  });

  it("常駐するもの・テストは with-lock.sh で包まない（テストは vitest 自身が並ぶ）", () => {
    for (const name of ["dev", "test", "test:shell"]) expect(pkg.scripts[name]).not.toContain("with-lock");
    expect(readSource("vitest.config.ts")).toContain("plugins: [heavyLock()]");
  });

  it("vitest は、手元で1本でも走らせるときだけ並ぶ", () => {
    const base = { env: {}, watch: false, files: 1 };
    expect(needsHeavyLock(base)).toBe(true);
    expect(needsHeavyLock({ ...base, files: 0 })).toBe(false);
    expect(needsHeavyLock({ ...base, watch: true })).toBe(false);
    expect(needsHeavyLock({ ...base, env: { CI: "true" } })).toBe(false);
    expect(needsHeavyLock({ ...base, env: { SINGLE_RUN_HELD: `other ${HEAVY_NAME}` } })).toBe(false);
    expect(needsHeavyLock({ ...base, env: { SINGLE_RUN_HELD: `${HEAVY_NAME}-other` } })).toBe(true);
  });
});
