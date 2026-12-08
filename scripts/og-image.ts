/**
 * `pnpm og:image`: 共有のプレビュー（OGP）の画像 app/opengraph-image.png（1200×630）を描き直す（#20）。
 *
 * 画像は静的なファイルとしてコミットし、vinext がメタデータのファイルとして配る。`next/og`（Satori＋resvg）で
 * 描くと、Worker に wasm が載り、描くたびに無料プランの CPU 時間（10ms）を超えうるため。
 * 色は app/globals.css のトークン、絵は components/icons.ts の「表」。文字は日本語のフォントがある手元で描く。
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ICONS } from "../components/icons.ts";
import { SITE_NAME } from "../lib/copy/site.ts";
import { cliArgs } from "./lib/args.ts";
import { LOCALE_CONTEXT, LOCALE_LAUNCH } from "./lib/browser-locale.ts";

cliArgs({ options: {}, usage: "pnpm og:image" });

const OUT = fileURLToPath(new URL("../app/opengraph-image.png", import.meta.url));
const WIDTH = 1200;
const HEIGHT = 630;

/** app/globals.css の @theme と同じ値。 */
const COLOR = { brand: "#c2410c", onBrand: "#ffffff", ink: "#1c1917", muted: "#57534e", canvas: "#f5f5f4" };

const icon = renderToStaticMarkup(createElement(ICONS.sheet, { size: 120, color: COLOR.onBrand, strokeWidth: 2.25 }));

const html = `<!doctype html>
<html lang="ja"><body style="margin:0">
<div style="width:${WIDTH}px;height:${HEIGHT}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:40px;
  background:${COLOR.canvas};font-family:'Hiragino Sans','Noto Sans JP',system-ui,sans-serif">
  <div style="display:flex;align-items:center;gap:40px">
    <div style="width:200px;height:200px;border-radius:48px;background:${COLOR.brand};display:flex;align-items:center;justify-content:center">${icon}</div>
    <div style="font-size:140px;font-weight:800;color:${COLOR.ink};letter-spacing:-2px">${SITE_NAME}</div>
  </div>
  <div style="font-size:52px;font-weight:700;color:${COLOR.muted}">持ち寄りの分担表</div>
</div>
</body></html>`;

const browser = await chromium.launch(LOCALE_LAUNCH);
try {
  const context = await browser.newContext({ ...LOCALE_CONTEXT, viewport: { width: WIDTH, height: HEIGHT } });
  const page = await context.newPage();
  await page.setContent(html);
  writeFileSync(OUT, await page.screenshot({ type: "png" }));
  console.log(`✓ ${WIDTH}×${HEIGHT} を描いた: app/opengraph-image.png`);
} finally {
  await browser.close();
}
