import type { FormFields } from "../forms.ts";
import { env } from "cloudflare:workers";
import { verifyCreationToken } from "../access/turnstile.ts";
import { isCapacityViolation } from "../db/errors.ts";
import { type ActionState, failure } from "../access/action-state.ts";
import { participantCredentials } from "../access/participant-lookup.ts";
import { participantSheetByToken } from "../access/queries.ts";
import {
  CLAIM_REJECTED,
  INVALID_INPUT,
  NAME_TAKEN,
  RELOAD_REQUIRED,
  CREATE_CHANGED,
  AT_CAPACITY,
  HUMAN_CHECK_FAILED,
} from "../copy/errors.ts";
import { saveClaims } from "../db/claims.ts";
import { db } from "../db/index.ts";
import { organizerPath, participantPath } from "../href.ts";
import { LINK_TOKEN_PATTERN } from "../access/link-token.ts";
import { DifferentSheetInput, insertSheet } from "./create.ts";
import { readClaimForm, readSheetForm, SHEET_FIELDS } from "./input.ts";
import { joinWithClaims } from "./join.ts";

export async function submitCreate(
  formData: FormFields,
  hostname: string,
): Promise<ActionState | { location: string }> {
  const input = readSheetForm(formData);
  if (input === null) return failure(INVALID_INPUT);
  const intent = formData.get(SHEET_FIELDS.intent);
  if (typeof intent !== "string" || !LINK_TOKEN_PATTERN.test(intent)) return failure(RELOAD_REQUIRED);
  if (
    env.APP_ENV === "production" &&
    !(await verifyCreationToken(formData.get("cf-turnstile-response"), env.TURNSTILE_SECRET, hostname))
  ) {
    return failure(HUMAN_CHECK_FAILED);
  }
  try {
    const { organizerToken } = await insertSheet(db(), input, intent);
    return { location: organizerPath(organizerToken) };
  } catch (error) {
    if (isCapacityViolation(error)) return failure(AT_CAPACITY);
    if (error instanceof DifferentSheetInput) return failure(CREATE_CHANGED);
    throw error;
  }
}

/**
 * 参加者が品目ごとの数を決める。まだ参加していなければ、表示名で参加者を作ってから書く。
 * 書くのは数が変わった品目だけ。先に埋まって書けなかった品目があれば、書けた分は残して失敗を返し、画面を出し直す。
 */
export async function submitClaims(
  formData: FormFields,
  key: string | null,
): Promise<ActionState | { location: string } | null> {
  const input = readClaimForm(formData);
  if (input === null) return failure(INVALID_INPUT);
  const credentials = await participantCredentials(input.token, key);
  if (!credentials) return null;
  const { token, keyHash } = credentials;
  const d = db();
  const changes = input.rows.filter((r) => r.quantity !== r.expectedMine);
  const joining = input.displayName !== "" && changes.length > 0 && changes.every((r) => r.expectedMine === 0);
  let written: boolean[] | null = null;
  if (joining && keyHash) {
    try {
      written = await joinWithClaims(d, { participantToken: token, keyHash, displayName: input.displayName, changes });
    } catch (error) {
      if (isCapacityViolation(error)) return failure(AT_CAPACITY);
      throw error;
    }
  }
  if (written === null) {
    // 初回送信の再送でも、同じ表の Cookie に結び付いた回答だけを直す。
    const entry = await participantSheetByToken(d, token, keyHash);
    if (!entry) return null;
    if (!keyHash) return failure(RELOAD_REQUIRED);
    if (!entry.participant) return failure(joining ? NAME_TAKEN : INVALID_INPUT);
    written = await saveClaims(d, { participantId: entry.participant.id, changes });
  }
  if (written.every(Boolean)) return { location: participantPath(token) };
  return {
    ok: false,
    message: CLAIM_REJECTED,
    outcomes: changes.map((change, i) => ({ itemId: change.itemId, saved: written[i] === true })),
  };
}
