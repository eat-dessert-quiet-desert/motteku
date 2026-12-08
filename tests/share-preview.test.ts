/**
 * 共有のプレビューとアクセス解析に、共有リンクの値と表の中身を渡さない（#20）。
 *
 * - アクセス解析のビーコンは送るときの `location.pathname` を読む。置くのはトップのルート（app/(site)/layout.tsx）だけにし、
 *   そのルートの下にパスに値が入るページ（動的な区画）を置かない。ルートレイアウトが別なので、表のページへの遷移は
 *   文書の読み込み直しになり、ビーコンが表のページの URL を見ない
 * - ページは2つのルート（`(site)`・`(sheets)`）のどちらかに置く。外に置くと、どちらの外枠にも入らない
 * - `metadata`・`generateMetadata` はルートレイアウトと、幹事・参加の目的だけを返す静的レイアウトに限る。表のページが書くと、表題が LINE などの
 *   プレビューとトークの履歴に残る（lib/copy/site.ts）
 */
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { lineOf, sourceTexts } from "../lib/testing/sources.ts";

const SITE_LAYOUT = "app/(site)/layout.tsx";
const ROOT_LAYOUTS: ReadonlySet<string> = new Set([SITE_LAYOUT, "app/(sheets)/layout.tsx"]);
const SCREEN_LAYOUTS = new Map([
  ["app/(sheets)/o/layout.tsx", 'export const metadata = screenMetadata("organize");'],
  ["app/(sheets)/s/layout.tsx", 'export const metadata = screenMetadata("participate");'],
]);
const BEACON_MODULE = /\/components\/AnalyticsBeacon\.tsx$/;

type Source = { rel: string; text: string };

function parse({ rel, text }: Source): ts.SourceFile {
  return ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

/** ビーコンの部品を import しているのにトップのルートでないもの。 */
export function beaconOffenders(files: readonly Source[]): string[] {
  return files.flatMap((file) =>
    parse(file)
      .statements.filter(
        (s): s is ts.ImportDeclaration =>
          ts.isImportDeclaration(s) &&
          ts.isStringLiteral(s.moduleSpecifier) &&
          BEACON_MODULE.test(s.moduleSpecifier.text) &&
          file.rel !== SITE_LAYOUT,
      )
      .map((s) => `${file.rel}:${lineOf(file.text, s.getStart())}（ビーコンはトップのルートだけ）`),
  );
}

/** ルートレイアウトの外で `metadata`・`generateMetadata` を export しているもの。 */
export function metadataOffenders(files: readonly Source[]): string[] {
  return files
    .filter((file) => !ROOT_LAYOUTS.has(file.rel))
    .flatMap((file) => {
      const out: string[] = [];
      const statements = parse(file).statements;
      const screenLayout = SCREEN_LAYOUTS.get(file.rel);
      const importsScreenMetadata = statements.some(
        (s) =>
          ts.isImportDeclaration(s) && s.getText() === 'import { screenMetadata } from "../../../lib/copy/site.ts";',
      );
      for (const s of statements) {
        const exported =
          ts.canHaveModifiers(s) && ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
        if (!exported || (importsScreenMetadata && s.getText() === screenLayout)) continue;
        const names = ts.isFunctionDeclaration(s)
          ? [s.name?.text]
          : ts.isVariableStatement(s)
            ? s.declarationList.declarations.map((d) => (ts.isIdentifier(d.name) ? d.name.text : undefined))
            : [];
        if (names.some((n) => n === "metadata" || n === "generateMetadata")) {
          out.push(`${file.rel}:${lineOf(file.text, s.getStart())}（メタデータはルートレイアウトの共通のものだけ）`);
        }
      }
      return out;
    });
}

/** ページがどちらのルートにも入っていない・トップのルートの下に動的な区画がある。 */
export function placementOffenders(rels: readonly string[]): string[] {
  return rels.flatMap((rel) => {
    if (!rel.endsWith("/page.tsx")) return [];
    if (rel.startsWith("app/(site)/") && rel.includes("["))
      return [`${rel}（トップのルートにパスの値を持つページを置かない）`];
    if (!rel.startsWith("app/(site)/") && !rel.startsWith("app/(sheets)/"))
      return [`${rel}（ページは app/(site) か app/(sheets) に置く）`];
    return [];
  });
}

const APP = sourceTexts({ roots: ["app"] });
const UI = sourceTexts({ roots: ["app", "components"] });

describe("共有のプレビューとアクセス解析", () => {
  it("空振りしていない（2つのルートとページを読み、見本に当たる）", () => {
    const rels = APP.map((f) => f.rel);
    for (const layout of ROOT_LAYOUTS) expect(rels).toContain(layout);
    expect(rels.filter((r) => r.endsWith("/page.tsx")).length).toBeGreaterThanOrEqual(2);
    expect(APP.find((f) => f.rel === SITE_LAYOUT)?.text).toContain("/components/AnalyticsBeacon.tsx");

    const page = 'import { AnalyticsBeacon } from "../../../../components/AnalyticsBeacon.tsx";\n';
    expect(beaconOffenders([{ rel: "app/(sheets)/o/[token]/page.tsx", text: page }])).toHaveLength(1);
    expect(beaconOffenders([{ rel: SITE_LAYOUT, text: page }])).toEqual([]);

    const meta = "export async function generateMetadata() {}\nexport const metadata = {};\nexport const other = 1;\n";
    expect(metadataOffenders([{ rel: "app/(sheets)/o/[token]/page.tsx", text: meta }])).toHaveLength(2);
    expect(metadataOffenders([{ rel: "app/(sheets)/layout.tsx", text: meta }])).toEqual([]);

    for (const [rel, declaration] of SCREEN_LAYOUTS) {
      const imported = 'import { screenMetadata } from "../../../lib/copy/site.ts";\n';
      expect(metadataOffenders([{ rel, text: imported + declaration }])).toEqual([]);
      expect(metadataOffenders([{ rel, text: declaration }])).toHaveLength(1);
      expect(
        metadataOffenders([{ rel, text: imported + "export const metadata = { title: sheet.title };" }]),
      ).toHaveLength(1);
    }
    expect(
      placementOffenders(["app/(site)/o/[token]/page.tsx", "app/x/page.tsx", "app/(sheets)/s/[t]/page.tsx"]),
    ).toEqual([
      "app/(site)/o/[token]/page.tsx（トップのルートにパスの値を持つページを置かない）",
      "app/x/page.tsx（ページは app/(site) か app/(sheets) に置く）",
    ]);
  });

  it("ビーコンを置くのはトップのルートだけ", () => {
    expect(beaconOffenders(UI), "ビーコンは app/(site)/layout.tsx から外さず、ほかで描かない").toEqual([]);
  });

  it("表のページはメタデータを書かない", () => {
    expect(metadataOffenders(APP), "lib/copy/site.ts の共通のものを使い、表題をプレビューに出さない").toEqual([]);
  });

  it("ページは2つのルートに分けて置く", () => {
    expect(placementOffenders(APP.map((f) => f.rel)), "パスに値を持つページは app/(sheets) に置く").toEqual([]);
  });
});
