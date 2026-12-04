/**
 * ディレクトリはドメインで割る（docs/architecture.md）。
 *
 * - `components/<名前>/` は `lib/<名前>/` があるものに限る（画面にしか無いドメインを作らない）
 * - 分類名（utils・helpers など）のディレクトリを作らない。広い名前は「一応そこへ置く」を呼ぶ
 * - `components/`・`lib/` を呼び名（幹事・参加者・運営者）で割らない。呼び名で割ると同じものが2つできる
 */
import { describe, expect, it } from "vitest";
import { relFromRepo, repoSourceFiles } from "../lib/testing/ts-project.ts";

/** 分類名を見る起点。 */
const ROOTS = ["app", "components", "lib", "scripts"] as const;

/** 何でも入る分類名。 */
const KIND_NAMES: ReadonlySet<string> = new Set([
  "utils",
  "util",
  "helpers",
  "helper",
  "common",
  "shared",
  "misc",
  "tools",
  "services",
  "lib",
  "libs",
  "ops",
]);

/** 呼び名（CLAUDE.md「呼び名」の幹事・参加者・運営者と、その言い換え）。 */
const ROLE_NAMES: ReadonlySet<string> = new Set([
  "organizer",
  "organizers",
  "host",
  "hosts",
  "kanji",
  "participant",
  "participants",
  "guest",
  "guests",
  "member",
  "members",
  "admin",
  "admins",
  "operator",
  "operators",
  "owner",
  "owners",
  "user",
  "users",
  "staff",
]);

/** 分類名の例外（ディレクトリ → 理由）。 */
const KIND_NAME_ALLOWED: ReadonlyMap<string, string> = new Map([
  ["scripts/lib", "スクリプトから import する判定の純粋関数の置き場（仕様 new-project のツリー）"],
]);

/** `lib/` に同名のドメインが無い `components/` の下のディレクトリ（ディレクトリ → 理由）。 */
const COMPONENT_DIRS_WITHOUT_DOMAIN: ReadonlyMap<string, string> = new Map();

/** ファイルの一覧から、ディレクトリ（頂点からの相対）を重複なしで返す。 */
export function directoriesOf(files: readonly string[]): string[] {
  const dirs = new Set<string>();
  for (const rel of files) {
    const parts = rel.split("/");
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
  }
  return [...dirs].sort();
}

/** 置き場の違反を `ディレクトリ（理由）` で返す。 */
export function layoutOffenders(files: readonly string[]): string[] {
  const dirs = directoriesOf(files);
  const out: string[] = [];
  for (const dir of dirs) {
    const [top, ...rest] = dir.split("/");
    if (!ROOTS.some((r) => r === top) || rest.length === 0) continue;
    const name = (rest.at(-1) ?? "").replace(/^\((.*)\)$/, "$1").toLowerCase();
    if (KIND_NAMES.has(name) && !KIND_NAME_ALLOWED.has(dir)) out.push(`${dir}（分類名のディレクトリ）`);
    if ((top === "components" || top === "lib") && ROLE_NAMES.has(name))
      out.push(`${dir}（呼び名で割ったディレクトリ）`);
    if (
      top === "components" &&
      rest.length === 1 &&
      !dirs.includes(`lib/${rest[0]}`) &&
      !COMPONENT_DIRS_WITHOUT_DOMAIN.has(dir)
    )
      out.push(`${dir}（lib/ に同名のドメインが無い）`);
  }
  return out;
}

describe("ディレクトリはドメインで割る", () => {
  const files = repoSourceFiles().map(relFromRepo);

  it("走査が空振りしていない", () => {
    expect(files.length).toBeGreaterThan(20);
    expect(directoriesOf(["lib/lists/a.ts", "lib/lists/b/c.ts"])).toEqual(["lib", "lib/lists", "lib/lists/b"]);
    expect(
      layoutOffenders([
        "lib/utils/a.ts",
        "app/(shared)/page.tsx",
        "lib/lists/helpers/a.ts",
        "components/organizer/Form.tsx",
        "components/items/Row.tsx",
        "lib/participant/a.ts",
      ]),
    ).toEqual([
      "app/(shared)（分類名のディレクトリ）",
      "components/items（lib/ に同名のドメインが無い）",
      "components/organizer（呼び名で割ったディレクトリ）",
      "components/organizer（lib/ に同名のドメインが無い）",
      "lib/lists/helpers（分類名のディレクトリ）",
      "lib/participant（呼び名で割ったディレクトリ）",
      "lib/utils（分類名のディレクトリ）",
    ]);
    expect(
      layoutOffenders([
        "components/Button.tsx",
        "components/lists/Row.tsx",
        "lib/lists/queries.ts",
        "lib/time.ts",
        "scripts/lib/gate.ts",
        "tests/agent/helpers.ts",
      ]),
    ).toEqual([]);
  });

  it("分類名・呼び名のディレクトリと、lib/ にドメインの無い components/ の下のディレクトリが無い", () => {
    expect(
      layoutOffenders(files),
      "中身のドメインの名前でディレクトリを切る（components/<名前> には lib/<名前> を作る）。どうしても要る例外は tests/module-layout.test.ts の許可リストに理由つきで足す",
    ).toEqual([]);
  });
});
