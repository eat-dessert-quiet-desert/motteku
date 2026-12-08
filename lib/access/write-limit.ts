import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { hashLinkToken } from "./link-token.ts";

/** 拠点内で同じ送信元の書き込みを数える。Cloudflare が付ける値だけを使い、D1 やログに残さない。 */
export async function allowWrite(
  kind: "create" | "edit" | "claim" | "report",
  h: Pick<Headers, "get">,
): Promise<boolean> {
  const limit = kind === "create" ? env.CREATE_LIMIT : kind === "report" ? env.CSP_LIMIT : env.POST_LIMIT;
  const source = h.get("cf-connecting-ip") ?? "unknown";
  const { success } = await limit.limit({ key: await hashLinkToken(source) });
  return success;
}

export async function allowActionWrite(kind: "create" | "edit" | "claim"): Promise<boolean> {
  return allowWrite(kind, await headers());
}
