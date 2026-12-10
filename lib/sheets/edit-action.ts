"use server";
import { revalidatePath } from "next/cache";
import { allowActionWrite } from "../access/write-limit.ts";
import { WRITE_LIMITED } from "../copy/errors.ts";
import { notFound } from "next/navigation";
import { failure, type ActionState } from "../access/action-state.ts";
import { organizerPath } from "../href.ts";
import { submitEdits } from "./submit-edits.ts";

export async function editItems(token: string, form: FormData): Promise<ActionState> {
  if (!(await allowActionWrite("edit"))) return failure(WRITE_LIMITED);
  const state = await submitEdits(token, form);
  if (!state) notFound();
  revalidatePath(organizerPath(token));
  return state;
}
