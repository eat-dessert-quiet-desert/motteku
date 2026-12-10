import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { prepareParticipantCookie } from "../lib/access/participant-cookie.ts";
import { screenMetadata, SITE_DESCRIPTION, SITE_NAME, SITE_VIEWPORT } from "../lib/copy/site.ts";
import { contentSecurityPolicy, CSP_HEADER, newNonce } from "../lib/csp/policy.ts";
import type { SheetScreen } from "../lib/sheets/screen.ts";

const commonMeta: Record<string, string> = {
  "application-name": SITE_NAME,
  description: SITE_DESCRIPTION,
  "theme-color": SITE_VIEWPORT.themeColor,
  "og:site_name": SITE_NAME,
  "og:title": SITE_NAME,
  "og:description": SITE_DESCRIPTION,
  "twitter:title": SITE_NAME,
  "twitter:description": SITE_DESCRIPTION,
};

// 3種類の共通 HTML だけを isolate 内で再利用する。リクエストや個人の値をキャッシュに渡さない。
const templates = new Map<SheetScreen["kind"], string>();

async function publicTemplate(kind: SheetScreen["kind"], env: Env) {
  const cached = templates.get(kind);
  if (cached !== undefined) return cached;
  // ASSETS は URL のパスでビルド成果物を引く。
  const asset = await env.ASSETS.fetch("https://assets.invalid/app/screen.html");
  if (!asset.ok) throw new Error("画面の HTML がありません");
  const template = await new HTMLRewriter()
    .on("title", {
      element(el) {
        el.setInnerContent(screenMetadata(kind).title);
      },
    })
    .on("meta", {
      element(el) {
        const name = el.getAttribute("name") ?? el.getAttribute("property") ?? "";
        const value =
          name === "og:image" || name === "twitter:image" ? "@@ORIGIN@@/opengraph-image.png" : commonMeta[name];
        if (value) el.setAttribute("content", value);
      },
    })
    .on('link[rel="modulepreload"]', {
      element(el) {
        el.setAttribute("nonce", "@@NONCE@@");
      },
    })
    .on("script", {
      element(el) {
        el.setAttribute("nonce", "@@NONCE@@");
        if (el.getAttribute("id") === "screen-data") el.setInnerContent("@@SCREEN@@");
        if (el.hasAttribute("data-beacon")) {
          if (kind !== "create" || !env.WEB_ANALYTICS_TOKEN) {
            el.remove();
            return;
          }
          el.removeAttribute("data-beacon");
          el.setAttribute("src", "https://static.cloudflareinsights.com/beacon.min.js");
          el.setAttribute("data-cf-beacon", JSON.stringify({ token: env.WEB_ANALYTICS_TOKEN, spa: false }));
        }
      },
    })
    .transform(asset)
    .text();
  templates.set(kind, template);
  return template;
}

export async function documentFor(request: NextRequest, screen: SheetScreen, env: Env, headers: Headers) {
  const template = await publicTemplate(screen.kind, env);
  const nonce = newNonce();
  headers.set(CSP_HEADER, contentSecurityPolicy({ nonce, creation: screen.kind === "create", dev: false }));
  headers.set("content-type", "text/html; charset=utf-8");
  // 値を差し込むのは一巡だけ。入力に置換用の印があっても再解釈しない。
  const data = JSON.stringify({ screen, environment: env.APP_ENV }).replaceAll("<", "\\u003c");
  const origin = new URL(request.url).origin.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  const html = template.replace(/@@(?:NONCE|SCREEN|ORIGIN)@@/g, (slot) =>
    slot === "@@NONCE@@" ? nonce : slot === "@@ORIGIN@@" ? origin : data,
  );
  const response = new NextResponse(html, { headers });
  prepareParticipantCookie(request, response);
  return response;
}
