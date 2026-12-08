/**
 * 表の書き込み（Server Action）。ここに置くのはフォームから呼ぶ関数だけ（"use server" のファイルの export は、どれも外から呼べる）。
 * 結果は必ず `ActionState` で返す（仕様 ui-parts の UI5）。成功したら、書いた後のページへ移る。
 */
"use server";
import { env } from "cloudflare:workers";
import { allowActionWrite } from "../access/write-limit.ts";
import { requestOrigin } from "../access/request-origin.ts";
import { verifyCreationToken } from "../access/turnstile.ts";
import { isCapacityViolation } from "../db/errors.ts";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionState, failure } from "../access/action-state.ts";
import { findParticipantByKey } from "../access/participant-lookup.ts";
import { openAsParticipant } from "../access/sheet-entry.ts";
import {
  CLAIM_REJECTED,
  INVALID_INPUT,
  NAME_TAKEN,
  RELOAD_REQUIRED,
  CREATE_CHANGED,
  WRITE_LIMITED,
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

export async function createSheet(formData: FormData): Promise<ActionState> {
  if (!(await allowActionWrite("create"))) return failure(WRITE_LIMITED);
  const input = readSheetForm(formData);
  if (input === null) return failure(INVALID_INPUT);
  const intent = formData.get(SHEET_FIELDS.intent);
  if (typeof intent !== "string" || !LINK_TOKEN_PATTERN.test(intent)) return failure(RELOAD_REQUIRED);
  if (
    env.APP_ENV === "production" &&
    !(await verifyCreationToken(
      formData.get("cf-turnstile-response"),
      env.TURNSTILE_SECRET,
      (await requestOrigin()).hostname,
    ))
  ) {
    return failure(HUMAN_CHECK_FAILED);
  }
  try {
    const { organizerToken } = await insertSheet(db(), input, intent);
    redirect(organizerPath(organizerToken));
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
export async function claimItems(formData: FormData): Promise<ActionState> {
  if (!(await allowActionWrite("claim"))) return failure(WRITE_LIMITED);
  const input = readClaimForm(formData);
  if (input === null) return failure(INVALID_INPUT);
  const { sheetId, participant, key } = await openAsParticipant(input.token);
  if (!key) return failure(RELOAD_REQUIRED);
  const changes = input.rows.filter((r) => r.quantity !== r.expectedMine);
  const d = db();
  const page = participantPath(input.token);
  let owner = participant;
  let written: boolean[] | null = null;
  if (owner === null) {
    if (!input.displayName || !changes.length || changes.some((r) => r.expectedMine !== 0))
      return failure(INVALID_INPUT);
    try {
      written = await joinWithClaims(d, { sheetId, key, displayName: input.displayName, changes });
    } catch (error) {
      if (isCapacityViolation(error)) return failure(AT_CAPACITY);
      throw error;
    }
    if (written === null) owner = await findParticipantByKey(d, sheetId, key);
  }
  if (written === null) {
    if (owner === null) return failure(NAME_TAKEN);
    written = await saveClaims(d, { participantId: owner.id, changes });
  }
  if (written.every(Boolean)) redirect(page);
  revalidatePath(page);
  return {
    ok: false,
    message: CLAIM_REJECTED,
    outcomes: changes.map((change, i) => ({ itemId: change.itemId, saved: written[i] === true })),
  };
}
