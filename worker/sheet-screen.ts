import { NextRequest } from "next/server";
import { LINK_TOKEN_PATTERN, newLinkToken } from "../lib/access/link-token.ts";
import { PARTICIPANT_COOKIE } from "../lib/access/participant-cookie.ts";
import { lookupParticipant } from "../lib/access/sheet-entry.ts";
import { findSheetByOrganizerToken } from "../lib/access/sheet-lookup.ts";
import { failure } from "../lib/access/action-state.ts";
import { WRITE_LIMITED } from "../lib/copy/errors.ts";
import { readLimitedText } from "../lib/access/request-body.ts";
import { allowWrite } from "../lib/access/write-limit.ts";
import { requestErrorLine } from "../lib/access/request-error.ts";
import { NOINDEX, SECURITY_HEADERS } from "../lib/csp/static-headers.ts";
import { db } from "../lib/db/index.ts";
import { CLAIM_FIELDS } from "../lib/sheets/input.ts";
import { organizerView } from "../lib/sheets/organizer-page.ts";
import { participantView } from "../lib/sheets/participant-page.ts";
import type { ScreenReply, SheetScreen } from "../lib/sheets/screen.ts";
import { submitEdits } from "../lib/sheets/submit-edits.ts";
import { submitClaims, submitCreate } from "../lib/sheets/submissions.ts";

import { documentFor } from "./screen-document.ts";

type Page = { kind: "create" } | { kind: "organize" | "participate"; token: string };

function pageOf(path: string): Page | null {
  if (path === "/") return { kind: "create" };
  const match = /^\/(o|s)\/([^/]+)$/.exec(path);
  if (!match?.[2] || !LINK_TOKEN_PATTERN.test(match[2])) return null;
  return { kind: match[1] === "o" ? "organize" : "participate", token: match[2] };
}

async function screenFor(page: Page, key: string | null, env: Env): Promise<SheetScreen | null> {
  if (page.kind === "create")
    return { ...page, intent: newLinkToken(), siteKey: env.APP_ENV === "production" ? env.TURNSTILE_SITE_KEY : "" };
  if (page.kind === "organize") {
    const sheet = await findSheetByOrganizerToken(db(), page.token);
    return sheet && { kind: page.kind, token: page.token, view: await organizerView(sheet) };
  }
  const entry = await lookupParticipant(page.token, key);
  return entry && { kind: page.kind, token: page.token, view: await participantView(entry) };
}

async function submit(request: NextRequest, page: Page, key: string | null, env: Env, headers: Headers) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return new Response(null, { status: 403, headers });
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/x-www-form-urlencoded")
    return new Response(null, { status: 415, headers });
  const kind = page.kind === "create" ? "create" : page.kind === "organize" ? "edit" : "claim";
  if (!(await allowWrite(kind, request.headers))) return Response.json({ state: failure(WRITE_LIMITED) }, { headers });
  const text = await readLimitedText(request, 1024 * 1024);
  if (text === null) return new Response(null, { status: 413, headers });
  const form = new FormData();
  for (const [name, value] of new URLSearchParams(text)) form.append(name, value);
  if (page.kind === "participate" && form.get(CLAIM_FIELDS.token) !== page.token)
    return new Response(null, { status: 400, headers });
  const result =
    page.kind === "create"
      ? await submitCreate(form, new URL(request.url).hostname)
      : page.kind === "organize"
        ? await submitEdits(page.token, form)
        : await submitClaims(form, key);
  if (!result) return new Response(null, { status: 404, headers });
  let reply: ScreenReply;
  if ("location" in result) reply = result;
  else {
    const refresh = page.kind === "organize" || (!result.ok && result.outcomes);
    const screen = refresh ? await screenFor(page, key, env) : null;
    reply = screen ? { state: result, screen } : { state: result };
  }
  return Response.json(reply, { headers });
}

/** 通常の画面とそのフォームだけを扱う。旧画面の Server Action・RSC・JS 無効時は vinext へ渡す。 */
export async function sheetResponse(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  if (
    url.searchParams.has("html") ||
    url.searchParams.has("_rsc") ||
    request.headers.has("rsc") ||
    request.headers.has("next-action") ||
    request.headers.get("accept")?.includes("text/x-component")
  )
    return null;
  const post = request.method === "POST" && request.headers.get("x-sheet-form") === "1";
  if (request.method !== "GET" && !post) return null;
  const page = pageOf(url.pathname);
  if (!page) return null;
  const headers = new Headers({ "cache-control": "no-store, must-revalidate" });
  for (const { key, value } of SECURITY_HEADERS) headers.set(key, value);
  if (page.kind !== "create") headers.set(NOINDEX.key, NOINDEX.value);
  try {
    const req = new NextRequest(request);
    const key = req.cookies.get(PARTICIPANT_COOKIE)?.value;
    const validKey = key && LINK_TOKEN_PATTERN.test(key) ? key : null;
    if (post) return await submit(req, page, validKey, env, headers);
    const screen = await screenFor(page, validKey, env);
    return screen && (await documentFor(req, screen, env, headers));
  } catch (error) {
    const routePath = page.kind === "create" ? "/" : page.kind === "organize" ? "/o/[token]" : "/s/[token]";
    console.error(requestErrorLine(error, request.method, { routePath, routeType: post ? "action" : "render" }));
    return new Response(null, { status: 500, headers });
  }
}
