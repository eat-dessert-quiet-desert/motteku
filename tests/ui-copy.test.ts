/**
 * 画面に説明文を書かせない（仕様 ui-parts の UI19・CLAUDE.md「画面の作り方」）と、
 * フォームから呼ぶ Server Action が結果を返すこと（UI5）を、ソースを読んで確かめる。
 *
 * - 説明文: app/・components/ の JSX の文字と文字列に、文の形（「。」・です／ます）が出たら落とす。
 *   見出し・ボタン・値は体言なので当たらない。残してよい説明（誤操作防止・アクセシビリティ・セキュリティ・法的）は
 *   `<Note why=…>` の中にだけ書ける（`why` は型で4種に限る）。ログ（console.*）は画面に出ないので見ない
 * - Server Action: "use server" のファイルが export する関数は、戻り値の型を `Promise<ActionState>` と書く
 */
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { lineOf, sourceTexts } from "../lib/testing/sources.ts";

const SENTENCE = /。|(です|ます|ません|でした|ました|ください)(?![\p{L}\p{N}])/u;

function parse(rel: string, text: string): ts.SourceFile {
  return ts.createSourceFile(
    rel,
    text,
    ts.ScriptTarget.Latest,
    true,
    rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

function insideNote(node: ts.Node): boolean {
  for (let p = node.parent; p !== undefined; p = p.parent) {
    if (ts.isJsxElement(p) && p.openingElement.tagName.getText() === "Note") return true;
  }
  return false;
}

function insideConsole(node: ts.Node): boolean {
  for (let p = node.parent; p !== undefined; p = p.parent) {
    if (ts.isCallExpression(p) && /^console\./.test(p.expression.getText())) return true;
  }
  return false;
}

export function sentenceOffenders(files: readonly { rel: string; text: string }[]): string[] {
  return files.flatMap(({ rel, text }) => {
    const out: string[] = [];
    const visit = (node: ts.Node) => {
      const isText = ts.isJsxText(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
      if (isText && SENTENCE.test(node.text) && !insideNote(node) && !insideConsole(node)) {
        out.push(`${rel}:${lineOf(text, node.getStart())}（${node.text.trim().slice(0, 30)}）`);
      }
      ts.forEachChild(node, visit);
    };
    visit(parse(rel, text));
    return out;
  });
}

export function serverActionOffenders(files: readonly { rel: string; text: string }[]): string[] {
  return files.flatMap(({ rel, text }) => {
    const sf = parse(rel, text);
    const first = sf.statements[0];
    const useServer =
      first !== undefined &&
      ts.isExpressionStatement(first) &&
      ts.isStringLiteral(first.expression) &&
      first.expression.text === "use server";
    if (!useServer) return [];
    return sf.statements.flatMap((s) => {
      if (!ts.isFunctionDeclaration(s) || !s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return [];
      if (s.type?.getText() === "Promise<ActionState>") return [];
      return [
        `${rel}:${lineOf(text, s.getStart())}（${s.name?.text ?? "default"} の戻り値が Promise<ActionState> でない）`,
      ];
    });
  });
}

describe("画面に説明文を書かせない", () => {
  const files = sourceTexts({ roots: ["app", "components"] });

  it("走査が空振りしていない", () => {
    expect(files.length).toBeGreaterThan(10);
    expect(
      sentenceOffenders([
        {
          rel: "components/Sample.tsx",
          text: [
            `export const a = <p>ここに品目を書きます。</p>;`,
            `export const b = <p>品目を足せます</p>;`,
            `export const c = <Note why="セキュリティ">人に渡さないでください。</Note>;`,
            `export const d = <button aria-label="品目を足す">作る</button>;`,
            `export function e() { console.error("送れませんでした。"); }`,
            `export const f = "表題を入れてください";`,
          ].join("\n"),
        },
      ]),
    ).toEqual([
      "components/Sample.tsx:1（ここに品目を書きます。）",
      "components/Sample.tsx:2（品目を足せます）",
      "components/Sample.tsx:6（表題を入れてください）",
    ]);
  });

  it("app/・components/ に文の形の文字が無い", () => {
    expect(
      sentenceOffenders(files),
      "説明は配置・大きさ・色・アイコンで伝える。誤操作防止・アクセシビリティ・セキュリティ・法的な説明だけ <Note why=…> に書く。文言は lib/copy/ に置く",
    ).toEqual([]);
  });
});

describe("Server Action は結果を返す", () => {
  const files = sourceTexts({ roots: ["app", "lib"] });

  it("走査が空振りしていない", () => {
    expect(files.some((f) => f.text.startsWith('"use server"') || f.text.includes('\n"use server";'))).toBe(true);
    expect(
      serverActionOffenders([
        {
          rel: "lib/a/actions.ts",
          text: [
            `"use server";`,
            `export async function ok(fd: FormData): Promise<ActionState> { return x; }`,
            `export async function bad(fd: FormData): Promise<void> {}`,
            `export async function untyped(fd: FormData) {}`,
            `async function inner() {}`,
          ].join("\n"),
        },
        { rel: "lib/a/plain.ts", text: `export async function f(): Promise<void> {}` },
      ]),
    ).toEqual([
      "lib/a/actions.ts:3（bad の戻り値が Promise<ActionState> でない）",
      "lib/a/actions.ts:4（untyped の戻り値が Promise<ActionState> でない）",
    ]);
  });

  it('"use server" のファイルが export する関数は Promise<ActionState> を返す', () => {
    expect(
      serverActionOffenders(files),
      "結果（lib/access/action-state.ts の ActionState）を返し、知らせるのは Form のトーストに任せる",
    ).toEqual([]);
  });
});
