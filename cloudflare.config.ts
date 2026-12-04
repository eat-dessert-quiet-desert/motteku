import { bindings, defineConfig, defineWorker } from "cf/config";

/** D1 の id。`scripts/db/migrate-local.sh` もこれを読む。 */
export const D1_ID = "113b59d1-7ce7-40ce-a87f-a8e153959b52";

export default defineConfig({
  worker: defineWorker({
    name: "motteku",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // 持ち寄り表の DB。マイグレーションは migrations/（drizzle-kit が書き、`cf d1 migrations apply` が当てる。docs/db.md）。
      // `cf d1 migrations apply` は id でしか宛先を受けず、手元の D1 もこの id で置き場が決まる。いまの値は手元用で、
      // 本番の D1 を作ったら（#19）その id に置き換える。
      DB: bindings.d1({ name: "motteku", id: D1_ID }),
    },
  }),
});
