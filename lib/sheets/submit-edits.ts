import type { FormFields } from "../forms.ts";
import { failure, success, type ActionState } from "../access/action-state.ts";
import { findSheetByOrganizerToken } from "../access/sheet-lookup.ts";
import { INVALID_INPUT } from "../copy/errors.ts";
import { db } from "../db/index.ts";
import { saveItemEdits } from "./edit.ts";
import { readItemEdits } from "./item-edits.ts";

export async function submitEdits(token: string, form: FormFields): Promise<ActionState | null> {
  const sheet = await findSheetByOrganizerToken(db(), token);
  if (!sheet) return null;
  const edits = readItemEdits(form);
  if (!edits) return failure(INVALID_INPUT);
  const conflicts = await saveItemEdits(db(), sheet.id, edits);
  return conflicts.length
    ? failure(
        "品目を確認してください（" + conflicts.join("、") + "）。キャンセルして開き直すと最新の状況を確認できます。",
      )
    : success("品目を保存");
}
