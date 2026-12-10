/**
 * テストの層は拡張子だけで決める（置き場で迷わせない）。詳しくは docs/testing.md。
 *
 *   `*.test.ts`        … node（ロジックと走査テスト）。`pnpm test`
 *   `*.shell.test.ts`  … 開発用の道具（フック・ゲートのスクリプト）をシェルごと起こすもの。`pnpm test:shell`（VITEST_SHELL=1 のときだけ組む）
 *   `*.test.tsx`       … 実ブラウザ（Playwright の Chromium・headless・390×844・ja-JP）。`pnpm test` に入る。`pnpm test:browser` で層だけ回す
 *   `*.db.test.ts`     … 実 DB（Miniflare の D1。lib/testing/d1.ts）。`pnpm test` に入る。`pnpm test:db` で層だけ回す
 *
 * vite.config.ts（Cloudflare のプラグイン入り）は読ませない。
 */
import { fileURLToPath } from "node:url";
import { playwright } from "@vitest/browser-playwright";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import type { BrowserCommand } from "vitest/node";
import { browserCacheDir } from "./scripts/lib/browser-cache.ts";
import { LOCALE_CONTEXT, LOCALE_LAUNCH } from "./scripts/lib/browser-locale.ts";
import { heavyLock } from "./scripts/lib/heavy-lock.ts";

const ROOT = fileURLToPath(new URL(".", import.meta.url));

const SHELL = Boolean(process.env["VITEST_SHELL"]);

/** スマホが主なので、実ブラウザの層の画面は iPhone の幅で固定する。 */
export const BROWSER_VIEWPORT = { width: 390, height: 844 } as const;

/**
 * ポインタを画面外へ退かす（lib/testing/browser-setup.ts が毎テストの前に呼ぶ）。実ブラウザのポインタはテストを
 * またいで残り、次に描いた部品が真下に来るとホバーが起きる。`userEvent.unhover()` は body の中央へ動かすだけで足りない。
 */
const parkPointer: BrowserCommand<[]> = async (ctx) => {
  await ctx.page.mouse.move(-1, -1);
};

/**
 * どの層からも外すもの。vitest の glob は `.` で始まるディレクトリにも入るので、
 * タスクごとの worktree（別ブランチの丸ごとの写し）を外さないと他人のテストまで走る。
 */
const EXCLUDE = ["**/node_modules/**", ".claude/worktrees/**", "scratch/**", "dist/**", ".vinext/**"];

export default defineConfig({
  // 手元では、走らせるテストが1本でもあれば品質ゲートと同じ列に並ぶ（scripts/lib/heavy-lock.ts）。
  plugins: [heavyLock()],
  test: {
    // 本番（Workers）は UTC。手元の時刻帯で通ってしまう日付の不具合を手元で再現する。
    env: { TZ: "UTC" },
    // 手元は本数で絞る（ゲートの中で他のレーンと同時に走るため。`%` はプロセスごとの上限）。CI は絞らない。
    maxWorkers: process.env["CI"] ? "100%" : 4,
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          include: ["**/*.test.ts"],
          exclude: [...EXCLUDE, "**/*.shell.test.ts", "**/*.db.test.ts"],
        },
      },
      // workerd を起こすので node の層より遅い。外部のサービスは要らないので、shell と違って毎回回す。
      { extends: true, test: { name: "db", include: ["**/*.db.test.ts"], exclude: EXCLUDE } },
      {
        extends: true,
        // 事前バンドルは毎回作り直し、置き場はプロセスごと（scripts/lib/browser-cache.ts）。
        // JSX はアプリと同じ変換（tsconfig は jsx: preserve で、変換はプラグインに任せている）。
        plugins: [react()],
        optimizeDeps: { force: true },
        cacheDir: browserCacheDir(ROOT),
        // vite.config.ts（vinext のプラグイン）を読まないので、部品が読む Next.js の API は vinext の実装へ向ける。
        resolve: { alias: { "next/navigation": "vinext/shims/navigation", "next/script": "vinext/shims/script" } },
        // vinext のプラグインがビルド時に埋める値（basePath は使っていない）。
        define: { "process.env.__NEXT_ROUTER_BASEPATH": JSON.stringify("") },
        test: {
          name: "browser",
          include: ["**/*.test.tsx"],
          exclude: EXCLUDE,
          setupFiles: ["./lib/testing/browser-setup.ts"],
          browser: {
            enabled: true,
            // 窓を出さない（仕様 playwright の PW8）。入れるのは headless shell だけ。
            headless: true,
            provider: playwright({ launchOptions: { ...LOCALE_LAUNCH }, contextOptions: { ...LOCALE_CONTEXT } }),
            instances: [{ browser: "chromium" }],
            viewport: BROWSER_VIEWPORT,
            // 失敗時のスクショをソースの隣に吐かせない（画像はコミットしない）。
            screenshotFailures: false,
            commands: { parkPointer },
          },
        },
      },
      ...(SHELL ? [{ extends: true, test: { name: "shell", include: ["**/*.shell.test.ts"], exclude: EXCLUDE } }] : []),
    ],
  },
});
