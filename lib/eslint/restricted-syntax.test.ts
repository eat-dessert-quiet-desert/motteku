/**
 * 禁じた書き方のセレクタが「全形を拾い、許す形は通す」ことと、eslint.config.mjs がそれを決めた範囲に掛けていることを見る。
 */
import { ESLint, Linter } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../testing/sources.ts";
import {
  ALLOWED_VALUES,
  ANY_JSON,
  BROWSER_LOCALE,
  LOCAL_TIME,
  SCRIPT_ARGS,
  type RestrictedSyntax,
} from "./restricted-syntax.ts";

const linter = new Linter();

/** コードの各行のうち、落ちた行の番号。 */
function flaggedLines(code: string, group: readonly RestrictedSyntax[]): number[] {
  const messages = linter.verify(
    code,
    [
      {
        files: ["**/*.ts"],
        languageOptions: { parser: tseslint.parser },
        rules: { "no-restricted-syntax": ["error", ...group] },
      },
    ],
    { filename: "sample.ts" },
  );
  return [...new Set(messages.map((m) => m.line))];
}

/** 1行1形の見本。`// ✗` の付いた行だけが落ちるはず。 */
function expectFlagged(code: string, group: readonly RestrictedSyntax[]) {
  const expected = code.split("\n").flatMap((line, i) => (line.includes("// ✗") ? [i + 1] : []));
  expect(expected.length).toBeGreaterThan(0);
  expect(flaggedLines(code, group)).toEqual(expected);
}

describe("禁じた書き方のセレクタ", () => {
  it("区分値: as で広げた includes を落とし、isAllowed と素の includes は通す", () => {
    expectFlagged(
      [
        `declare const KINDS: readonly ("a" | "b")[]; declare const v: string; declare function isAllowed(x: unknown, y: unknown): boolean;`,
        `export const a = (KINDS as readonly string[]).includes(v); // ✗`,
        `export const b = KINDS.includes(v as "a") ? (v as "a") : null; // ✗`,
        `export function c() { if (KINDS.includes(v as "a")) return v as "a"; return null; } // ✗`,
        `export function d() { if (KINDS.includes(v as "a")) { return v as "a"; } return null; } // ✗`,
        `export const e = isAllowed(KINDS, v);`,
        `export const f = ["a", "b"].includes(v);`,
        `export function g() { if (KINDS.includes(v as "a")) return true; return false; }`,
      ].join("\n"),
      ALLOWED_VALUES,
    );
  });

  it("スクリプトの引数: process.argv の手書きとフラグの比較を落とし、slice と入口の判定は通す", () => {
    expectFlagged(
      [
        `declare const args: string[]; declare const a: string;`,
        `export const x1 = process.argv.includes("--dry-run"); // ✗`,
        `export const x2 = process.argv[2]; // ✗`,
        `export const x3 = process.argv; // ✗`,
        `export const x4 = args.includes("--dry-run"); // ✗`,
        `export const x5 = args.indexOf("-n"); // ✗`,
        `export const x5b = args.includes("--"); // ✗`,
        `export const x6 = a.startsWith("--out="); // ✗`,
        `export const x7 = a === "--all"; // ✗`,
        `export function x8() { switch (a) { case "--all": return 1; default: return 0; } } // ✗`,
        `export const y1 = process.argv.slice(2);`,
        `export const y2 = process.argv[1];`,
        `export const y4 = a.startsWith("-1");`,
      ].join("\n"),
      SCRIPT_ARGS,
    );
  });

  it("時刻: ローカル TZ の API・ISO 文字列の切り出し・as DayKey を落とし、UTC の API は通す", () => {
    expectFlagged(
      [
        `type DayKey = string; declare const d: Date; declare const s: string;`,
        `export const x1 = d.getFullYear(); // ✗`,
        `export const x2 = d.getDay(); // ✗`,
        `export const x3 = d.setHours(23, 59, 59, 999); // ✗`,
        `export const x4 = d.getTimezoneOffset(); // ✗`,
        `export const x5 = new Date(2026, 6, 21); // ✗`,
        `export const x6 = d.toISOString().slice(0, 10); // ✗`,
        `export const x7 = s as DayKey; // ✗`,
        `export const y1 = d.getUTCFullYear();`,
        `export const y2 = new Date(0);`,
        `export const y3 = new Date("2026-07-21T01:00:00Z");`,
        `export const y4 = d.toISOString();`,
        `export const y5 = (1000).toLocaleString("ja-JP");`,
      ].join("\n"),
      LOCAL_TIME,
    );
  });

  it("JSON: JSON.parse と Array.isArray を落とし、lib/json.ts の道具は通す", () => {
    expectFlagged(
      [
        `declare const s: string; declare function parseJson(s: string): unknown;`,
        `export const x1 = JSON.parse(s); // ✗`,
        `export const x2 = Array.isArray(s); // ✗`,
        `export const y1 = parseJson(s);`,
        `export const y2 = JSON.stringify(s);`,
      ].join("\n"),
      ANY_JSON,
    );
  });

  it("ブラウザ: 言語を渡さない launch と newContext を落とし、渡したものは通す", () => {
    expectFlagged(
      [
        `declare const chromium: any; declare const browser: any; declare const LOCALE_LAUNCH: object; declare const LOCALE_CONTEXT: object;`,
        `export const x1 = chromium.launch(); // ✗`,
        `export const x2 = chromium.launchPersistentContext("/tmp/p", { headless: true }); // ✗`,
        `export const x3 = browser.newContext({ viewport: { width: 390, height: 844 } }); // ✗`,
        `export const y1 = chromium.launch(LOCALE_LAUNCH);`,
        `export const y2 = chromium.launch({ ...LOCALE_LAUNCH, headless: true });`,
        `export const y3 = browser.newContext({ ...LOCALE_CONTEXT, viewport: { width: 390, height: 844 } });`,
      ].join("\n"),
      BROWSER_LOCALE,
    );
  });
});

describe("eslint.config.mjs の範囲", () => {
  const eslint = new ESLint({ cwd: REPO_ROOT });

  /** そのパスに掛かる no-restricted-syntax のセレクタ。 */
  async function selectorsFor(rel: string): Promise<Set<string>> {
    const config = (await eslint.calculateConfigForFile(rel)) as { rules?: Record<string, unknown[]> };
    const entries = (config.rules?.["no-restricted-syntax"] ?? []).slice(1) as RestrictedSyntax[];
    return new Set(entries.map((e) => e.selector));
  }

  const has = (selectors: Set<string>, group: readonly RestrictedSyntax[]) =>
    group.every((g) => selectors.has(g.selector));

  it.each([
    // [パス, 区分値, 引数, 時刻, JSON]（ブラウザの言語は全部に掛かる）
    ["app/page.tsx", true, false, true, true],
    ["components/Button.tsx", true, false, true, true],
    ["lib/lists/queries.ts", true, false, true, true],
    ["lib/forms.ts", true, false, true, true],
    ["lib/time.ts", true, false, false, true],
    ["lib/json.ts", true, false, true, false],
    ["lib/collections.ts", false, false, true, true],
    ["lib/time.test.ts", true, false, false, false],
    ["lib/testing/sources.ts", true, false, false, false],
    ["scripts/delegate-target.ts", true, true, false, false],
    ["scripts/lib/args.ts", true, false, false, false],
    ["scripts/lib/args.test.ts", true, false, false, false],
    [".claude/hooks/pre-tool-use.ts", true, false, false, false],
  ] as const)("%s", async (rel, allowed, args, time, json) => {
    const selectors = await selectorsFor(rel);
    expect(has(selectors, BROWSER_LOCALE)).toBe(true);
    expect([
      has(selectors, ALLOWED_VALUES),
      has(selectors, SCRIPT_ARGS),
      has(selectors, LOCAL_TIME),
      has(selectors, ANY_JSON),
    ]).toEqual([allowed, args, time, json]);
  });
});
