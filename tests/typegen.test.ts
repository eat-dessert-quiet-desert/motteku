/**
 * 型の生成物（Workers の束縛・ルートの型）が、型情報を読む工程より先に揃うことを固定する（docs/testing.md）。
 * 生成物は gitignore 済みで、作りたての作業場所には無い。無いまま lint を流すと、束縛を読む箇所が
 * `any` 扱いになって no-unsafe-* が数十件落ち、原因が読み取れない（#83）。
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { GENERATED_TYPES, missingGeneratedTypes, missingGeneratedTypesNotice } from "../lib/eslint/generated-types.ts";
import { readSource } from "../lib/testing/sources.ts";

const pkg = JSON.parse(readSource("package.json")) as { scripts: Record<string, string> };

describe("型の生成は1箇所で決め、型情報を読む工程の前に流す", () => {
  it.each([
    ["typecheck", "tsc"],
    ["lint", "eslint"],
  ])("pnpm %s は %s の前に pnpm typegen を流す", (name, tool) => {
    const script = pkg.scripts[name] ?? "";
    const typegen = script.indexOf("pnpm -s typegen && ");
    expect(typegen, script).toBeGreaterThan(-1);
    expect(typegen).toBeLessThan(script.indexOf(`${tool} `));
    // 生成のコマンドを工程ごとに書き写さない。
    expect(script).not.toMatch(/vinext typegen|cf workers types/);
  });

  it("pnpm typegen 自身は列に並ばない（並んだ工程の中から呼ぶ）", () => {
    expect(pkg.scripts["typegen"]).toMatch(/vinext typegen .*&& cf workers types /);
    expect(pkg.scripts["typegen"]).not.toContain("with-lock");
  });

  it("pnpm lint に足した引数（--cache など）は eslint へ渡る", () => {
    expect(pkg.scripts["lint"]).toMatch(/eslint .* "\$@"' sh$/);
  });

  it("worktree の用意でも生成する（commit の前の lint-staged とエディタは pnpm lint を通らない）", () => {
    // 用意は本体側のスクリプトで流すので、typegen をまだ持たない古いブランチでは飛ばす。
    expect(readSource("scripts/worktree/setup.sh")).toMatch(/^\s*\(cd "\$DIR" && pnpm -s run --if-present typegen\)/m);
  });
});

describe("生成物の一覧", () => {
  it("どれも gitignore 済みで、tsconfig の対象に入っている", () => {
    const ignored = readSource(".gitignore").split("\n");
    const { include } = JSON.parse(readSource("tsconfig.json")) as { include: string[] };
    for (const file of GENERATED_TYPES) {
      const top = file.split("/")[0] ?? file;
      expect(
        ignored.some((l) => l === top || l === `${top}/`),
        `.gitignore に ${top} が無い`,
      ).toBe(true);
      expect(
        include.some((g) => g === file || file.startsWith(`${g.split("*")[0] ?? g}`)),
        `tsconfig: ${file}`,
      ).toBe(true);
    }
  });
});

describe("生成物が無いときの知らせ", () => {
  const root = mkdtempSync(join(tmpdir(), "motteku-typegen-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("無いファイルだけを挙げ、流すコマンドを添える", () => {
    expect(missingGeneratedTypes(root)).toEqual([...GENERATED_TYPES]);
    const [first, ...rest] = GENERATED_TYPES;
    if (first === undefined) throw new Error("GENERATED_TYPES が空");
    mkdirSync(dirname(join(root, first)), { recursive: true });
    writeFileSync(join(root, first), "");
    expect(missingGeneratedTypes(root)).toEqual(rest);
    expect(missingGeneratedTypesNotice(root)).toContain("pnpm typegen");
    for (const file of rest) expect(missingGeneratedTypesNotice(root)).toContain(file);
  });

  it("揃っていれば何も出さない", () => {
    for (const file of GENERATED_TYPES) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), "");
    }
    expect(missingGeneratedTypesNotice(root)).toBe("");
  });
});
