/**
 * 違反の報告の受け口の中身（app/api/csp-report/route.ts から呼ぶ）。本文を読み、語彙を絞って残す。
 *
 * 誰でも撃てるので、本文は `MAX_BODY_BYTES` までしか読まない（超えたら読むのをやめて捨てる）。
 * 壊れた本文・知らない形は黙って捨てる。送り手（ブラウザ）は応答を見ないので、どの場合も同じ応答を返す。
 */
import { allowWrite } from "../access/write-limit.ts";
import { db } from "../db/index.ts";
import { parseJson } from "../json.ts";
import { readCspViolations } from "./report.ts";
import { recordCspViolations } from "./store.ts";

/** 読む本文の上限。報告1件は 1〜2KiB で、`MAX_REPORTS` 件でも収まる。 */
export const MAX_BODY_BYTES = 64 * 1024;

/** 本文を上限まで読む。超えたら null（残りは読まずに打ち切る）。 */
export async function readLimitedText(request: Request, limit: number): Promise<string | null> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) return null;
  if (request.body === null) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export async function receiveCspReport(request: Request): Promise<void> {
  if (!(await allowWrite("report", request.headers))) return;
  const text = await readLimitedText(request, MAX_BODY_BYTES);
  if (text === null) return;
  const violations = readCspViolations(parseJson(text), new URL(request.url).origin);
  await recordCspViolations(db(), violations);
}
