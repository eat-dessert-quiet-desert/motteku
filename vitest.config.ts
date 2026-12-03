// vite.config.ts（Cloudflare のプラグイン入り）を読ませないため、テストは別の設定で回す。
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
