import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

/**
 * 手元の D1 の id。どのアカウントの D1 でもない。`cf d1 migrations apply` は id でしか宛先を受けず、
 * 手元の D1 の置き場（`.cloudflare/state/`）もこの id で決まる。`scripts/db/migrate-local.ts` もこれを読む。
 */
export const LOCAL_D1_ID = "113b59d1-7ce7-40ce-a87f-a8e153959b52";

/** 本番の D1 の id を置く環境変数。アカウントの資源を特定できるのでコミットせず、手元の `.env` に置く（`.env.example`）。 */
export const PRODUCTION_D1_ID_VAR = "PRODUCTION_D1_ID";

/**
 * Cloudflare Web Analytics のサイトの token を置く環境変数（#20）。ページに載る値だが、アカウントのサイトを指すので
 * コミットせず手元の `.env` に置く。無ければビーコンを出さない（デプロイは止めない）。読むのは本番だけ。
 */
export const WEB_ANALYTICS_TOKEN_VAR = "WEB_ANALYTICS_TOKEN";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type EnvironmentName = "local" | "production";

/**
 * 環境の一覧。設定を評価するときの mode（`--mode`）で選ぶ。手順は `docs/deploy.md`。
 *
 * - production: `pnpm run deploy`（`vinext-cloudflare deploy --env production` が vite と cf に mode を渡す）と、
 *   `cf … --mode production`。本番の D1 の id は手元の `.env` から読む（`vinext-cloudflare deploy` と `cf` が読み込む）。
 * - local: それ以外。`vite dev`（mode は development）・`pnpm build` と `pnpm start`（`--mode local-build`。`local` は .env.local と重なるので Vite が mode 名に許さない）・mode を渡さない `cf`。
 *   `vite build` と `vite preview` は既定の mode が production なので、package.json の script で mode を変えている。
 */
export const ENVIRONMENTS: Record<
  EnvironmentName,
  { readonly d1Id: () => string; readonly webAnalyticsToken: () => string }
> = {
  local: { d1Id: () => LOCAL_D1_ID, webAnalyticsToken: () => "" },
  production: { d1Id: productionD1Id, webAnalyticsToken: () => process.env[WEB_ANALYTICS_TOKEN_VAR]?.trim() ?? "" },
};

export function environmentOf(mode: string | undefined): EnvironmentName {
  return mode === "production" ? "production" : "local";
}

function productionD1Id(): string {
  const v = process.env[PRODUCTION_D1_ID_VAR]?.trim() ?? "";
  if (!UUID.test(v)) {
    throw new Error(
      `${PRODUCTION_D1_ID_VAR} が${v === "" ? "無い" : " UUID の形でない"}。本番の D1 の id を手元の .env に書く（.env.example・docs/deploy.md）`,
    );
  }
  return v;
}

export default defineConfig((ctx) => {
  const environment = environmentOf(ctx.mode);
  return {
    worker: defineWorker({
      name: "motteku",
      entrypoint: "./worker/index.ts",
      triggers: [triggers.scheduled({ schedule: "17 * * * *" })],
      compatibilityDate: "2026-12-03",
      compatibilityFlags: ["nodejs_compat"],
      assets: {
        htmlHandling: "none",
        notFoundHandling: "none",
        runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*", "!/favicon.ico"],
      },
      // 例外は instrumentation.ts の onRequestError が1行の JSON で書き、Workers Logs に残す。
      // リクエストごとの記録（invocation logs）は URL を持ち、共有リンクの値がパスに入るので残さない。
      observability: { enabled: true, logs: { enabled: true, invocationLogs: false } },
      env: {
        ASSETS: bindings.assets(),
        // 番号はこのアプリが決めた用途別の名前空間。同じアカウントの他の Worker と共有しない。
        CREATE_LIMIT: bindings.rateLimit({ namespace: "2101", simple: { limit: 5, period: 60 } }),
        POST_LIMIT: bindings.rateLimit({ namespace: "2102", simple: { limit: 60, period: 60 } }),
        CSP_LIMIT: bindings.rateLimit({ namespace: "2103", simple: { limit: 20, period: 60 } }),
        TURNSTILE_SITE_KEY: bindings.text(
          environment === "production" ? (process.env.TURNSTILE_SITE_KEY?.trim() ?? "") : "",
        ),
        TURNSTILE_SECRET: environment === "production" ? bindings.secret() : bindings.text(""),
        // 持ち寄り表の DB。マイグレーションは migrations/（drizzle-kit が書き、`cf d1 migrations apply` が当てる。docs/db.md）。
        DB: bindings.d1({ name: "motteku", id: ENVIRONMENTS[environment].d1Id() }),
        // 画面に出す環境の名前（production 以外で出す。components/AppShell.tsx）。
        APP_ENV: bindings.text<EnvironmentName>(environment),
        // トップに載せるアクセス解析のビーコンの token。空なら出さない（components/AnalyticsBeacon.tsx）。
        WEB_ANALYTICS_TOKEN: bindings.text(ENVIRONMENTS[environment].webAnalyticsToken()),
        // vinext が例外を既定で console.error に出すのを止め、onRequestError を唯一の口にする（実際のパスを書かないため）。
        VINEXT_QUIET: bindings.text("1"),
      },
    }),
  };
});
