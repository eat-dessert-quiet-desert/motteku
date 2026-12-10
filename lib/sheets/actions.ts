"use server";
import { allowActionWrite } from "../access/write-limit.ts";
import { WRITE_LIMITED } from "../copy/errors.ts";
import { requestOrigin } from "../access/request-origin.ts";
import { readParticipantKey } from "../access/participant-key.ts";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { failure, type ActionState } from "../access/action-state.ts";
import { participantPath } from "../href.ts";
import { CLAIM_FIELDS } from "./input.ts";
import { submitClaims, submitCreate } from "./submissions.ts";

export async function createSheet(form: FormData): Promise<ActionState> {
  if (!(await allowActionWrite("create"))) return failure(WRITE_LIMITED);
  const result = await submitCreate(form, (await requestOrigin()).hostname);
  if ("location" in result) redirect(result.location);
  return result;
}

export async function claimItems(form: FormData): Promise<ActionState> {
  if (!(await allowActionWrite("claim"))) return failure(WRITE_LIMITED);
  const result = await submitClaims(form, await readParticipantKey());
  if (result === null) notFound();
  if ("location" in result) redirect(result.location);
  const token = form.get(CLAIM_FIELDS.token);
  if (!result.ok && result.outcomes && typeof token === "string") revalidatePath(participantPath(token));
  return result;
}
