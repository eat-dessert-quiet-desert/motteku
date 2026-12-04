/**
 * テストの層は拡張子だけで決める（置き場で迷わせない）。詳しくは docs/testing.md。
 *
 *   `*.test.ts`        … node（ロジックと走査テスト）。`pnpm test`
 *   `*.shell.test.ts`  … 開発用の道具（フック・ゲートのスクリプト）をシェルごと起こすもの。`pnpm test:shell`（VITEST_SHELL=1 のときだけ組む）
 *   `*.test.tsx`       … 実ブラウザ（最初の画面と一緒に入れる。それまで置くと tests/test-layers.test.ts が落とす）
 *   `*.db.test.ts`     … 実 DB（Miniflare の D1。lib/testing/d1.ts）。`pnpm test` に入る。`pnpm test:db` で層だけ回す
 *
 * vite.config.ts（Cloudflare のプラグイン入り）は読ませない。
 */
import { defineConfig } from "vitest/config";
import { heavyLock } from "./scripts/lib/heavy-lock.ts";

const SHELL = Boolean(process.env["VITEST_SHELL"]);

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
      ...(SHELL ? [{ extends: true, test: { name: "shell", include: ["**/*.shell.test.ts"], exclude: EXCLUDE } }] : []),
    ],
  },
});
