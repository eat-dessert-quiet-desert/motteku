/** ローカルビルドの2画面を、毎回新しいスマホ幅のブラウザで測る。外部へのリクエストを遮断する。 */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import type { Browser } from "playwright";
import type * as WebVitals from "web-vitals";
import { LOCALE_CONTEXT } from "./lib/browser-locale.ts";

declare global {
  interface Window {
    webVitals?: typeof WebVitals;
  }
}

type MetricName = "LCP" | "CLS" | "INP";
const METRICS: readonly MetricName[] = ["LCP", "CLS", "INP"];
const RUNS = 9;

async function measure(browser: Browser, url: URL, button: string | RegExp, library: string) {
  const context = await browser.newContext({
    ...LOCALE_CONTEXT,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  try {
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort(),
    );
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript({ content: library });
    await page.goto(url.href);
    // web-vitals は初回描画の PerformanceEntry も buffered で取得する。
    await page.evaluate(() => {
      const api = window.webVitals;
      if (!api) throw new Error("計測用の web-vitals を読み込めない");
      const record = ({ name, value }: WebVitals.Metric) => sessionStorage.setItem(name, String(value));
      api.onLCP(record);
      api.onCLS(record);
      api.onINP(record, { durationThreshold: 16 });
    });
    await page.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length > 0);
    await page.getByRole("button", { name: button, exact: typeof button === "string" }).tap();
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
    // ページを離れて観測値を確定する。値だけを同一オリジンの次の文書で読む。
    await page.goto(new URL("/api/hello", url).href);
    return await page.evaluate((names) => names.map((name) => sessionStorage.getItem(name)), [...METRICS]);
  } finally {
    await context.close();
  }
}

export async function measureSheets(browser: Browser, organizer: string, participant: string) {
  const library = await readFile(createRequire(import.meta.url).resolve("web-vitals"), "utf8");
  for (const [role, url, button] of [
    ["幹事", organizer, "品目を編集"],
    ["参加", participant, /引き受ける数を増やす/],
  ] as const) {
    const samples = [];
    for (let i = 0; i < RUNS; i++) samples.push(await measure(browser, new URL(url), button, library));
    for (const [index, name] of METRICS.entries()) {
      const values = samples
        .flatMap((sample) => (sample[index] == null ? [] : [Number(sample[index])]))
        .sort((a, b) => a - b);
      const p75 = values[Math.ceil(values.length * 0.75) - 1];
      console.log(
        `${role} ${name} 取得 ${values.length}/${RUNS}、p75 ${p75 ?? "未取得"}、範囲 ${values[0] ?? "—"}〜${values.at(-1) ?? "—"}${name === "CLS" ? "" : " ms"}`,
      );
    }
  }
}
