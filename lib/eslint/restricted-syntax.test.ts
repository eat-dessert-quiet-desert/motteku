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
  FORM_ACTION,
  HAND_MADE_ACTION_ROW,
  ICON_LIBRARY,
  RAW_HEADING,
  RAW_HREF,
  RAW_SQL_TYPES,
  RAW_SUBMIT_BUTTON,
  ROLE_DIALOG,
  SCRIPT_ARGS,
  UI_OWNERS,
  UI_PARTS,
  type RestrictedSyntax,
} from "./restricted-syntax.ts";

const linter = new Linter();

/** コードの各行のうち、落ちた行の番号。 */
function flaggedLines(code: string, group: readonly RestrictedSyntax[], filename = "sample.ts"): number[] {
  const messages = linter.verify(
    code,
    [
      {
        files: ["**/*.ts", "**/*.tsx"],
        languageOptions: { parser: tseslint.parser },
        rules: { "no-restricted-syntax": ["error", ...group] },
      },
    ],
    { filename },
  );
  return [...new Set(messages.map((m) => m.line))];
}

/** 1行1形の見本。`// ✗` の付いた行だけが落ちるはず。 */
function expectFlagged(code: string, group: readonly RestrictedSyntax[], filename = "sample.ts") {
  const expected = code.split("\n").flatMap((line, i) => (line.includes("// ✗") ? [i + 1] : []));
  expect(expected.length).toBeGreaterThan(0);
  expect(flaggedLines(code, group, filename)).toEqual(expected);
}

/** JSX の見本（1行1形）。行末に `// ✗` の付いた行だけが落ちるはず。 */
function expectFlaggedJsx(lines: readonly string[], group: readonly RestrictedSyntax[]) {
  expectFlagged(lines.join("\n"), group, "sample.tsx");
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

describe("画面の部品へ寄せる書き方のセレクタ", () => {
  const head = `declare const f: () => Promise<void>; declare function Form(p: object): null; declare function redirect(u: string): never; declare const router: { push(u: string): void }; declare const id: string; declare function sheetPath(id: string): string;`;

  it("フォーム: 素の <form action> を落とし、Form と action の無い form は通す", () => {
    expectFlaggedJsx(
      [
        head,
        `export const a = <form action={f} />; // ✗`,
        `export const b = <Form action={f} />;`,
        `export const c = <form onSubmit={f} />;`,
      ],
      FORM_ACTION,
    );
  });

  it("送信ボタン: type=submit の button と input を落とし、type=button は通す", () => {
    expectFlaggedJsx(
      [
        head,
        `export const a = <button type="submit">作る</button>; // ✗`,
        `export const b = <input type="submit" />; // ✗`,
        `export const c = <button type="button">足す</button>;`,
      ],
      RAW_SUBMIT_BUTTON,
    );
  });

  it("操作行: flex・justify-end・gap が揃った行を落とし、どれかが欠けたものは通す", () => {
    expectFlaggedJsx(
      [
        head,
        `export const a = <div className="mt-4 flex justify-end gap-2" />; // ✗`,
        `export const b = <div className="flex items-center gap-2" />;`,
        `export const c = <div className="flex justify-end" />;`,
      ],
      HAND_MADE_ACTION_ROW,
    );
  });

  it("モーダル: role=dialog・alertdialog と <dialog> を落とし、ほかの role は通す", () => {
    expectFlaggedJsx(
      [
        head,
        `export const a = <div role="dialog" />; // ✗`,
        `export const b = <div role="alertdialog" />; // ✗`,
        `export const c = <dialog open />; // ✗`,
        `export const d = <div role="status" />;`,
      ],
      ROLE_DIALOG,
    );
  });

  it("見出し・アイコン: 素の h1〜h6 と lucide-react の import を落とす", () => {
    expectFlaggedJsx(
      [head, `export const a = <h1>表</h1>; // ✗`, `export const b = <h6>表</h6>; // ✗`, `export const c = <p>表</p>;`],
      RAW_HEADING,
    );
    expectFlaggedJsx(
      [
        `import { Plus } from "lucide-react"; // ✗`,
        `import { ICONS } from "./icons.ts";`,
        `export const a = [Plus, ICONS];`,
      ],
      ICON_LIBRARY,
    );
  });

  it("URL: 手書きの href・redirect・router.push を落とし、lib/href.ts の関数と外部の URL は通す", () => {
    expectFlaggedJsx(
      [
        head,
        `export const a = <a href="/o/x">幹事</a>; // ✗`,
        `export const b = <a href={"/s/x"}>参加</a>; // ✗`,
        "export const c = <a href={`/s/${id}`}>参加</a>; // ✗",
        `export function d() { redirect("/"); } // ✗`,
        "export function e() { redirect(`/o/${id}`); } // ✗",
        `export function g() { router.push("/s/x"); } // ✗`,
        `export const h = <a href={sheetPath(id)}>参加</a>;`,
        `export const i = <a href="https://example.com">外</a>;`,
        `export function j() { redirect(sheetPath(id)); }`,
      ],
      RAW_HREF,
    );
  });
});

describe("生の SQL 式のセレクタ", () => {
  it("mapWith の無い sql<Date> と生の count( を落とし、mapWith 付きと count() は通す", () => {
    expectFlagged(
      [
        `declare const sql: any; declare function count(): unknown;`,
        "export const a = sql<Date>`max(created_at)`; // ✗",
        "export const b = sql<number>`count(*)`; // ✗",
        "export const c = sql<number>`coalesce(sum(q), 0), COUNT (id)`; // ✗",
        "export const d = sql<Date>`max(created_at)`.mapWith(Number);",
        "export const e = sql<number>`coalesce(sum(q), 0)`.mapWith(Number);",
        "export const f = count();",
      ].join("\n"),
      RAW_SQL_TYPES,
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

  it("画面の部品の項目は app/・components/・lib/ に掛かり、部品そのものだけが自分の項目を外す（名指しが当たっている）", async () => {
    for (const rel of ["app/page.tsx", "components/sheets/ItemRows.tsx", "lib/sheets/actions.ts"]) {
      const selectors = await selectorsFor(rel);
      expect(
        UI_PARTS.every((g) => has(selectors, g)),
        rel,
      ).toBe(true);
    }
    expect([...UI_OWNERS.keys()].length).toBeGreaterThan(0);
    for (const [rel, own] of UI_OWNERS) {
      const selectors = await selectorsFor(rel);
      expect(has(selectors, own), `${rel} が自分の項目を外していない`).toBe(false);
      expect(
        UI_PARTS.filter((g) => g !== own).every((g) => has(selectors, g)),
        `${rel} がほかの項目まで外している`,
      ).toBe(true);
    }
  });

  it("画面のファイルだけが DB 層の import で落ちる", async () => {
    const config = async (rel: string) =>
      ((await eslint.calculateConfigForFile(rel)) as { rules?: Record<string, unknown[]> }).rules?.[
        "no-restricted-imports"
      ];
    for (const rel of ["app/page.tsx", "components/Form.tsx"]) expect(await config(rel), rel).toBeDefined();
    expect(await config("lib/sheets/organizer-page.ts")).toBeUndefined();
    const messages = linter.verify(
      [
        'import { db } from "../../lib/db/index.ts";',
        'import { href } from "../../lib/href.ts";',
        'import { x } from "../lib/dbx.ts";',
      ].join("\n"),
      { rules: { "no-restricted-imports": (await config("app/page.tsx")) as Linter.RuleEntry } },
      { filename: "sample.js" },
    );
    expect(messages.map((m) => m.line)).toEqual([1]);
  });

  it("confirm と alert は、画面のファイルで裸の呼び出しと window. の両方が落ちる", async () => {
    const config = (await eslint.calculateConfigForFile("components/Form.tsx")) as { rules?: Linter.RulesRecord };
    const pick = (name: string): Linter.RuleEntry => config.rules?.[name] ?? "off";
    const rules: Linter.RulesRecord = {
      "no-restricted-globals": pick("no-restricted-globals"),
      "no-restricted-properties": pick("no-restricted-properties"),
    };
    const messages = linter.verify(
      ['confirm("x");', 'window.alert("x");', 'globalThis.confirm("x");', 'console.log("x");'].join("\n"),
      { rules },
      { filename: "sample.js" },
    );
    expect(messages.map((m) => `${m.line}:${m.ruleId ?? ""}`)).toEqual([
      "1:no-restricted-globals",
      "2:no-restricted-properties",
      "3:no-restricted-properties",
    ]);
  });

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
