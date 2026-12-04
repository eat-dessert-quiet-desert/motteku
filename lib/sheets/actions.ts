/**
 * 表の書き込み（Server Action）。ここに置くのはフォームから呼ぶ関数だけ（"use server" のファイルの export は、どれも外から呼べる）。
 * 結果は必ず `ActionState` で返す（仕様 ui-parts の UI5）。成功したら幹事のページへ移る。
 */
"use server";
import { redirect } from "next/navigation";
import { type ActionState, failure } from "../access/action-state.ts";
import { INVALID_INPUT } from "../copy/errors.ts";
import { db } from "../db/index.ts";
import { organizerPath } from "../href.ts";
import { insertSheet } from "./create.ts";
import { readSheetForm } from "./input.ts";

export async function createSheet(formData: FormData): Promise<ActionState> {
  const input = readSheetForm(formData);
  if (input === null) return failure(INVALID_INPUT);
  const { organizerToken } = await insertSheet(db(), input);
  redirect(organizerPath(organizerToken));
}
