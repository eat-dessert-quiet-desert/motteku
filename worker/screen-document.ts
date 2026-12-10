import type {} from "@vitejs/plugin-rsc/types";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { prepareParticipantCookie } from "../lib/access/participant-cookie.ts";
import { screenMetadata } from "../lib/copy/site.ts";
import { contentSecurityPolicy, CSP_HEADER, newNonce } from "../lib/csp/policy.ts";
import type { SheetScreen } from "../lib/sheets/screen.ts";

function attribute(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

export async function documentFor(
  origin: string,
  screen: SheetScreen,
  env: Env,
  headers: Headers,
  participant?: NextRequest,
) {
  const { default: template } = await import.meta.viteRsc.loadModule<{ default: string }>("ssr", "screen-template");
  const nonce = newNonce();
  headers.set(CSP_HEADER, contentSecurityPolicy({ nonce, creation: screen.kind === "create", dev: false }));
  headers.set("content-type", "text/html; charset=utf-8");
  // 値を差し込むのは一巡だけ。入力に置換用の印があっても再解釈しない。
  const data = JSON.stringify({ screen, environment: env.APP_ENV }).replaceAll("<", "\\u003c");
  const beacon = env.WEB_ANALYTICS_TOKEN;
  const escapedOrigin = attribute(origin);
  const slots: Record<string, string> = {
    "@@TITLE@@": attribute(screenMetadata(screen.kind).title),
    "@@ORIGIN@@": escapedOrigin,
    "<!--@@CANONICAL@@-->": screen.kind === "create" ? `<link rel="canonical" href="${escapedOrigin}/">` : "",
    "@@NONCE@@": nonce,
    "@@SCREEN@@": data,
    "<!--@@BEACON@@-->":
      screen.kind === "create" && beacon
        ? `<script defer nonce="${nonce}" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon="${attribute(JSON.stringify({ token: beacon, spa: false }))}"></script>`
        : "",
  };
  const html = template.replace(
    /@@(?:TITLE|NONCE|SCREEN|ORIGIN)@@|<!--@@(?:BEACON|CANONICAL)@@-->/g,
    (slot) => slots[slot] ?? slot,
  );
  if (!participant) return new Response(html, { headers });
  const response = new NextResponse(html, { headers });
  prepareParticipantCookie(participant, response);
  return response;
}
