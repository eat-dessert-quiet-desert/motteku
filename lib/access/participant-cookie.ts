import type { NextRequest, NextResponse } from "next/server";
import { participantPath } from "../href.ts";
import { LINK_TOKEN_PATTERN, newLinkToken } from "./link-token.ts";

export const PARTICIPANT_COOKIE = "participant";

/** 最初の画面応答で鍵を渡す。保存応答が届かない場合にも同じブラウザから回答を開ける。 */
export function prepareParticipantCookie(request: NextRequest, response: NextResponse): void {
  if (request.method !== "GET") return;
  const token = /^\/s\/([^/]+)\/?$/.exec(new URL(request.url).pathname)?.[1];
  if (!token || !LINK_TOKEN_PATTERN.test(token)) return;
  if (LINK_TOKEN_PATTERN.test(request.cookies.get(PARTICIPANT_COOKIE)?.value ?? "")) return;
  setParticipantCookie(response, token);
}

/** 検証済みの参加用リンクにだけ、新しい鍵を設定する。 */
export function setParticipantCookie(response: NextResponse, token: string): void {
  response.cookies.set(PARTICIPANT_COOKIE, newLinkToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV !== "development",
    sameSite: "lax",
    path: participantPath(token),
    maxAge: 400 * 24 * 60 * 60,
  });
}
