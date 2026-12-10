import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

import { SITE_DESCRIPTION, SITE_NAME, SITE_VIEWPORT } from "./lib/copy/site.ts";
import { FIXED_CSP, NOINDEX, SECURITY_HEADERS } from "./lib/csp/static-headers.ts";

// client が資産名を確定し、その後の ssr ビルドが同じ HTML を Worker のモジュールにする。
let screenHtml: string | undefined;
const screenModule = "virtual:motteku-screen-html";

export default defineConfig({
  html: { cspNonce: "@@NONCE@@" },
  environments: {
    client: { build: { rolldownOptions: { input: { screen: "app/screen.html" } } } },
    ssr: { build: { rolldownOptions: { input: { "screen-template": screenModule } } } },
  },
  plugins: [
    vinext(),
    {
      name: "sheet-screen-template",
      resolveId(id) {
        return id === screenModule ? "\0" + id : null;
      },
      load(id) {
        if (id !== "\0" + screenModule) return;
        if (this.environment.config.build.write && this.environment.mode === "build" && !screenHtml)
          throw new Error("画面の HTML がビルドされていません");
        return "export default " + JSON.stringify(screenHtml ?? "");
      },
      generateBundle: {
        order: "post",
        handler(_options, bundle) {
          if (this.environment.name !== "client") return;
          const asset = bundle["app/screen.html"];
          if (asset?.type !== "asset" || typeof asset.source !== "string") throw new Error("画面の HTML がありません");
          const meta = { SITE_NAME, SITE_DESCRIPTION, THEME_COLOR: SITE_VIEWPORT.themeColor };
          screenHtml = asset.source.replace(
            /@@(SITE_NAME|SITE_DESCRIPTION|THEME_COLOR)@@/g,
            (_, key: keyof typeof meta) =>
              meta[key].replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;"),
          );
          delete bundle["app/screen.html"];
        },
      },
    },
    {
      name: "static-asset-headers",
      apply: "build",
      applyToEnvironment: (env) => env.name === "client",
      generateBundle() {
        const headers = [...SECURITY_HEADERS, FIXED_CSP, NOINDEX];
        this.emitFile({
          type: "asset",
          fileName: "_headers",
          source: [
            "/" + this.environment.config.build.assetsDir + "/*",
            "  Cache-Control: public, max-age=31536000, immutable",
            ...headers.map(({ key, value }) => `  ${key}: ${value}`),
            "",
          ].join("\n"),
        });
      },
    },
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
