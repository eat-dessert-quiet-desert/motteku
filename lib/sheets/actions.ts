/**
 * 表の書き込み（Server Action）。ここに置くのはフォームから呼ぶ関数だけ（"use server" のファイルの export は、どれも外から呼べる）。
 * 結果は必ず `ActionState` で返す（仕様 ui-parts の UI5）。成功したら、書いた後のページへ移る。
 */
"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionState, failure } from "../access/action-state.ts";
import { rememberParticipantKey } from "../access/participant-key.ts";
import { openAsParticipant } from "../access/sheet-entry.ts";
import { CLAIM_REJECTED, INVALID_INPUT, NAME_TAKEN } from "../copy/errors.ts";
import { saveClaims } from "../db/claims.ts";
import { db } from "../db/index.ts";
import { organizerPath, participantPath } from "../href.ts";
import { insertSheet } from "./create.ts";
import { readClaimForm, readSheetForm } from "./input.ts";
import { insertParticipant, removeParticipant } from "./join.ts";
import { ownQuantities } from "./queries.ts";

export async function createSheet(formData: FormData): Promise<ActionState> {
  const input = readSheetForm(formData);
  if (input === null) return failure(INVALID_INPUT);
  const { organizerToken } = await insertSheet(db(), input);
  redirect(organizerPath(organizerToken));
}

/**
 * 参加者が品目ごとの数を決める。まだ参加していなければ、表示名で参加者を作ってから書く。
 * 書くのは数が変わった品目だけ。先に埋まって書けなかった品目があれば、書けた分は残して失敗を返し、画面を出し直す。
 */
export async function claimItems(formData: FormData): Promise<ActionState> {
  const input = readClaimForm(formData);
  if (input === null) return failure(INVALID_INPUT);
  const { sheetId, participant } = await openAsParticipant(input.token);
  const d = db();
  const page = participantPath(input.token);

  if (participant !== null) {
    const before = await ownQuantities(d, participant.id);
    const changes = input.rows.filter((r) => r.quantity !== (before.get(r.itemId) ?? 0));
    const written = await saveClaims(d, { participantId: participant.id, changes });
    return written.includes(false) ? rejected(page) : redirect(page);
  }

  const changes = input.rows.filter((r) => r.quantity > 0);
  if (input.displayName === "" || changes.length === 0) return failure(INVALID_INPUT);
  const joined = await insertParticipant(d, { sheetId, displayName: input.displayName });
  if (joined === null) return failure(NAME_TAKEN);
  const written = await saveClaims(d, { participantId: joined.id, changes });
  if (!written.includes(true)) {
    await removeParticipant(d, { sheetId, participantId: joined.id });
    return rejected(page);
  }
  await rememberParticipantKey(input.token, joined.key);
  return written.includes(false) ? rejected(page) : redirect(page);
}

/** 先に埋まった。残りの数が変わっているので、同じ応答でページを描き直させる。 */
function rejected(page: string): ActionState {
  revalidatePath(page);
  return failure(CLAIM_REJECTED);
}
