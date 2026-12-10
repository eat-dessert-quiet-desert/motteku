import { sheetResponse } from "./sheet-screen.ts";
import { connect } from "../lib/db/client.ts";
import { expireSheets } from "../lib/sheets/retention.ts";

// fetch-handler の実体はビルド時に選ばれる。このアプリは App Router の入口を使う。
async function fallback() {
  const module = await import("vinext/server/fetch-handler");
  return module.default as typeof import("vinext/server/app-router-entry").default;
}
const removeElement: HTMLRewriterElementContentHandlers = {
  element(el) {
    el.remove();
  },
};
const missingDocument = new HTMLRewriter()
  .on("script", removeElement)
  .on('link[rel="modulepreload"]', removeElement)
  .on('link[as="script"]', removeElement)
  .on("title:not([data-missing])", removeElement);

export default {
  async scheduled(event, env) {
    await expireSheets(connect(env.DB), event.scheduledTime);
  },
  async fetch(request, env, ctx) {
    if (process.env.NODE_ENV !== "development") {
      const screen = await sheetResponse(request, env);
      if (screen) return screen;
    }
    const response = await (await fallback()).fetch(request, env, ctx);
    // 404 の操作は通常のリンクだけ。現在のパスと params を含む hydration データを配らない。
    return response.status === 404 && response.headers.get("Content-Type")?.startsWith("text/html")
      ? missingDocument.transform(response)
      : response;
  },
} satisfies ExportedHandler<Env>;
