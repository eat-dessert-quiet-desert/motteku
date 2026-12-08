/**
 * 重複検出（`pnpm dup`。設定は `.jscpd.json`）を、一時リポジトリで本物の設定ごと起こして確かめる（docs/testing.md）。
 *
 * このリポジトリ自身には当てない（ブランチの中身で結果が変わるため）。確かめるのは設定の効き方:
 * `origin/main` に既にある書き写しは通し、増えた分だけ落とす。道具を上げて既定が変わったら、ここが落ちる。
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "../lib/testing/child-env.ts";
import { REPO_ROOT } from "../lib/testing/sources.ts";
import { tempRepo } from "../lib/testing/temp-repo.ts";

const repo = tempRepo("motteku-dup-");
afterAll(() => repo.remove());

/** 既定のしきい値（50トークン・5行）を超える、名前ごとに中身の違う関数。 */
const block = (name: string) =>
  [
    `export function ${name}Total(rows: readonly { ${name}: number; count: number }[]): number {`,
    "  let total = 0;",
    "  for (const row of rows) {",
    `    if (row.${name} < 0) throw new Error("${name} が負");`,
    `    total += row.${name} * row.count;`,
    "  }",
    `  return Math.round(total * 100) / 100 + "${name}".length;`,
    "}",
    "",
  ].join("\n");

/** 重なるのが import だけの2ファイル用。 */
const IMPORTS = [
  'import { execFileSync, spawnSync } from "node:child_process";',
  'import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";',
  'import { tmpdir } from "node:os";',
  'import { join } from "node:path";',
  'import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";',
  "",
].join("\n");

/** `origin/main` にある木。テストが書き換えたら、終わりにここへ戻す。 */
const BASE: Record<string, string> = {
  ".gitignore": "/scratch/\n",
  // 道具を入れる前からある書き写し。
  "lib/old-a.ts": block("old"),
  "lib/old-b.ts": block("old"),
  "lib/single.ts": block("single"),
};

const touched: string[] = [];
function put(rel: string, text: string): void {
  repo.put(rel, text);
  touched.push(rel);
}
function remove(rel: string): void {
  rmSync(join(repo.dir, rel), { force: true });
  touched.push(rel);
}
afterEach(() => {
  for (const rel of touched.splice(0)) {
    const base = BASE[rel];
    if (base === undefined) rmSync(join(repo.dir, rel), { force: true });
    else repo.put(rel, base);
  }
});

const dup = () =>
  spawnSync(join(REPO_ROOT, "node_modules/.bin/jscpd"), ["--no-colors"], {
    cwd: repo.dir,
    encoding: "utf8",
    env: childEnv(),
    timeout: CHILD_TIMEOUT_MS,
  });

beforeAll(() => {
  copyFileSync(join(REPO_ROOT, ".jscpd.json"), join(repo.dir, ".jscpd.json"));
  for (const [rel, text] of Object.entries(BASE)) repo.put(rel, text);
  repo.git("add", ".");
  repo.git("commit", "-q", "-m", "init");
  // 比べる先は origin/main。bare を立てずに ref だけ作る。
  repo.git("update-ref", "refs/remotes/origin/main", "main");
});

describe("重複検出（.jscpd.json）", () => {
  it("origin/main に既にある書き写しは、見つけたうえで通す", () => {
    const r = dup();
    expect(r.stdout).toContain("Found 1 clones");
    expect(r.status).toBe(0);
  });

  it("書き写しを足すと落ち、どことどこかを出す", () => {
    put("lib/new-a.ts", block("fresh"));
    put("lib/new-b.ts", block("fresh"));
    const r = dup();
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("[NEW]");
    expect(r.stdout).toContain("lib/new-a.ts");
    expect(r.stdout).toContain("lib/new-b.ts");
  });

  it("既にあるファイルを写しても落ちる", () => {
    put("lib/copy.ts", block("single"));
    expect(dup().status).toBe(1);
  });

  it("既にある書き写しの3つ目を足しても落ちる", () => {
    put("lib/old-c.ts", block("old"));
    expect(dup().status).toBe(1);
  });

  it(".ts と .tsx をまたぐ書き写しも落ちる", () => {
    put("components/Copy.tsx", block("single"));
    expect(dup().status).toBe(1);
  });

  it("重なるのが import だけなら落ちない", () => {
    put("lib/imports-a.ts", IMPORTS + block("left"));
    put("lib/imports-b.ts", IMPORTS + block("right"));
    expect(dup().status).toBe(0);
  });

  it(".gitignore のディレクトリ（使い捨ての置き場）は見ない", () => {
    put("scratch/copy.ts", block("single"));
    expect(dup().status).toBe(0);
  });

  it("書き写しの置き場を動かしただけなら落ちない", () => {
    remove("lib/old-b.ts");
    put("lib/moved/old-b.ts", block("old"));
    expect(dup().status).toBe(0);
  });

  it("既にある書き写しを両方とも同じに直すと落ちる（中身で見分けるので。寄せるか、理由を書いて囲む）", () => {
    const edited = block("old").replace("let total = 0;", "let total = 1;");
    put("lib/old-a.ts", edited);
    put("lib/old-b.ts", edited);
    expect(dup().status).toBe(1);
  });

  it("理由があって残す写しは、jscpd:ignore で囲めば通る", () => {
    put("lib/kept.ts", `// jscpd:ignore-start\n${block("single")}// jscpd:ignore-end\n`);
    expect(dup().status).toBe(0);
  });

  it("比べる先が無ければ落ちる（黙って全部を新規にも、全部を既存にもしない）", () => {
    repo.git("update-ref", "-d", "refs/remotes/origin/main");
    try {
      const r = dup();
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("origin/main");
    } finally {
      repo.git("update-ref", "refs/remotes/origin/main", "main");
    }
  });
});
