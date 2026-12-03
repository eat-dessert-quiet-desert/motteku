/**
 * Codex に、Claude Code と同じ指示・skill・権限・フックが効いていること（docs/agents.md「Codex への渡し方」）。
 */
import { spawnSync } from "node:child_process";
import { lstatSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { read, ROOT } from "./helpers.ts";

const permissions = JSON.parse(read(".claude/settings.json")).permissions as Record<"deny" | "ask", string[]>;

/** 途中に `*` が入り、Codex の前方一致の規則で書けないもの。フックか、人の判断に任せる。 */
const NOT_MIRRORED: Record<string, string> = {
  "Bash(gh api repos/:owner/:repo/pulls/*/merge *)": "フック（checks/merge.ts）が止める",
  "Bash(gh issue comment * --delete-last*)": "Codex の規則では書けない。消したコメントは GitHub の履歴に残る",
  "Bash(gh pr comment * --delete-last*)": "Codex の規則では書けない。消したコメントは GitHub の履歴に残る",
};

interface CodexRule {
  readonly pattern: string[];
  readonly decision: string;
}

const codexRules: CodexRule[] = [...read(".codex/rules/claude-permissions.rules").matchAll(/prefix_rule\(pattern = \[([^\]]*)\], decision = "(\w+)"/g)].map(
  (m) => ({ pattern: [...(m[1] ?? "").matchAll(/"([^"]*)"/g)].map((w) => w[1] ?? ""), decision: m[2] ?? "" }),
);

const mirrored = (["deny", "ask"] as const).flatMap((kind) =>
  permissions[kind]
    .filter((r) => r.startsWith("Bash(") && !(r in NOT_MIRRORED))
    .map((rule) => ({ rule, kind, words: rule.replace(/^Bash\(/, "").replace(/ \*\)$/, "").split(" ") })),
);

describe("settings.json の Bash の deny / ask と .codex/rules の突き合わせ", () => {
  it.each(mirrored.map((m) => [m.rule, m] as const))("%s が写してある", (_, m) => {
    const decision = m.kind === "deny" ? "forbidden" : "prompt";
    expect(codexRules).toContainEqual({ pattern: m.words, decision });
  });

  it("写していないものは、途中に * が入るものだけ", () => {
    for (const rule of Object.keys(NOT_MIRRORED)) {
      expect([...permissions.deny, ...permissions.ask]).toContain(rule);
      expect(rule.replace(/ \*\)$/, ")").replace(/\*\)$/, ")")).toContain("*");
    }
  });

  it("Codex の規則は、すべて settings.json に元がある", () => {
    for (const r of codexRules) {
      expect(mirrored.map((m) => m.words.join(" ")), r.pattern.join(" ")).toContain(r.pattern.join(" "));
    }
  });
});

describe("リンクと hooks.json", () => {
  it.each([
    ["AGENTS.md", "CLAUDE.md"],
    [".agents/skills", "../.claude/skills"],
  ])("%s → %s", (link, target) => {
    expect(lstatSync(join(ROOT, link)).isSymbolicLink()).toBe(true);
    expect(readlinkSync(join(ROOT, link))).toBe(target);
  });

  it("hooks.json は、各イベントで変換スクリプトを呼ぶだけ", () => {
    const hooks = JSON.parse(read(".codex/hooks.json")).hooks as Record<string, { hooks: { command: string }[] }[]>;
    expect(Object.keys(hooks).sort()).toEqual(["PostToolUse", "PreToolUse", "Stop"]);
    for (const [event, entries] of Object.entries(hooks)) {
      for (const e of entries) for (const h of e.hooks) expect(h.command).toContain(`claude-hooks.sh" ${event}`);
    }
  });
});

describe("変換スクリプト（.codex/hooks/claude-hooks.sh）に Codex の形の入力を流す", () => {
  const run = (input: unknown) => {
    const r = spawnSync("bash", [join(ROOT, ".codex", "hooks", "claude-hooks.sh"), "PreToolUse"], {
      input: JSON.stringify({ hook_event_name: "PreToolUse", cwd: ROOT, ...(input as object) }),
      encoding: "utf8",
      cwd: ROOT,
    });
    expect(r.status).toBe(0);
    return r.stdout === "" ? undefined : JSON.parse(r.stdout).hookSpecificOutput;
  };
  const patch = (file: string) => ({ tool_name: "apply_patch", tool_input: { command: `*** Begin Patch\n*** Add File: ${file}\n+x\n*** End Patch\n` } });

  it("シェルのマージを止める", () => {
    expect(run({ tool_name: "Bash", tool_input: { command: "gh pr merge 1" } })?.permissionDecision).toBe("deny");
  });

  it("パッチで .env を書くのを止める", () => {
    expect(run(patch(".env"))?.permissionDecision).toBe("deny");
  });

  it("パッチで規約の paths に当たるファイルを書くと、規約を載せる", () => {
    expect(run(patch(".github/workflows/x.yml"))?.additionalContext).toContain(".claude/rules/workflows.md");
  });

  it("ふつうのコマンドには何も返さない", () => {
    expect(run({ tool_name: "Bash", tool_input: { command: "git status" }, session_id: "" })).toBeUndefined();
  });
});
