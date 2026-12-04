/**
 * 画面の色を `app/globals.css` の `@theme` のトークンだけにする（CLAUDE.md「画面の作り方」）。
 *
 * 見た目の正はトークンと `components/` 直下の部品に置き、色を画面ごとに考えさせない。
 * Tailwind の素のパレット色（`bg-slate-500`・`text-white`）と任意値の色（`bg-[#fff]`）が
 * app/・components/ のコードに出たら落とす。コメントは見ない。
 */
import { describe, expect, it } from "vitest";
import { lineOf, sourceTexts, stripComments } from "../lib/testing/sources.ts";

const PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTILITY =
  "bg|text|border(?:-[xytrbls])?|ring|ring-offset|outline|fill|stroke|from|via|to|divide|placeholder|decoration|accent|caret|shadow";
const RAW_COLOR = new RegExp(
  `(?<![\\w-])(?:${UTILITY})-(?:(?:${PALETTE})-\\d{2,3}|black|white|\\[(?:#|rgb|hsl|oklch|color)[^\\]]*\\])(?:\\/\\d+)?(?![\\w-])`,
  "g",
);

export function rawColorOffenders(files: readonly { rel: string; text: string }[]): string[] {
  return files.flatMap(({ rel, text }) =>
    [...stripComments(text, rel).matchAll(RAW_COLOR)].map((m) => `${rel}:${lineOf(text, m.index)}（${m[0]}）`),
  );
}

describe("画面の色はトークンだけ", () => {
  const files = sourceTexts({ roots: ["app", "components"] });

  it("走査が空振りしていない", () => {
    expect(files.length).toBeGreaterThan(10);
    expect(
      rawColorOffenders([
        {
          rel: "components/Sample.tsx",
          text: [
            `export const a = <p className="bg-slate-500 text-ink">x</p>;`,
            `export const b = <p className="hover:text-white">x</p>;`,
            `export const c = <p className="border-t-red-600/50">x</p>;`,
            `export const d = <p className="bg-[#c2410c]">x</p>;`,
            `export const e = <p className="bg-brand text-on-brand border-line font-black">x</p>;`,
            `// bg-slate-500 はコメントなので見ない`,
          ].join("\n"),
        },
      ]),
    ).toEqual([
      "components/Sample.tsx:1（bg-slate-500）",
      "components/Sample.tsx:2（text-white）",
      "components/Sample.tsx:3（border-t-red-600/50）",
      "components/Sample.tsx:4（bg-[#c2410c]）",
    ]);
  });

  it("app/・components/ に素のパレット色・任意値の色が無い", () => {
    expect(
      rawColorOffenders(files),
      "色は app/globals.css の @theme のトークン（bg-brand・text-muted など）で書く。足りなければトークンを足す",
    ).toEqual([]);
  });
});
