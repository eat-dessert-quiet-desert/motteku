import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

import { FIXED_CSP, NOINDEX, SECURITY_HEADERS } from "./lib/csp/static-headers.ts";

export default defineConfig({
  environments: { client: { build: { rolldownOptions: { input: { screen: "app/screen.html" } } } } },
  plugins: [
    vinext(),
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
