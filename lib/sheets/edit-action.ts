"use server";
import { revalidatePath } from "next/cache";
import { failure, success, type ActionState } from "../access/action-state.ts";
import { openAsOrganizer } from "../access/sheet-entry.ts";
import { allowActionWrite } from "../access/write-limit.ts";
import { INVALID_INPUT, WRITE_LIMITED } from "../copy/errors.ts";
import { db } from "../db/index.ts";
import { organizerPath } from "../href.ts";
import { saveItemEdits } from "./edit.ts";
import { readItemEdits } from "./item-edits.ts";

export async function editItems(token: string, form: FormData): Promise<ActionState> {
  if (!(await allowActionWrite("edit"))) return failure(WRITE_LIMITED);
  const sheet = await openAsOrganizer(token);
  const edits = readItemEdits(form);
  if (!edits) return failure(INVALID_INPUT);
  const conflicts = await saveItemEdits(db(), sheet.id, edits);
  revalidatePath(organizerPath(token));
  return conflicts.length
    ? failure(
        "品目を確認してください（" + conflicts.join("、") + "）。キャンセルして開き直すと最新の状況を確認できます。",
      )
    : success("品目を保存");
}
