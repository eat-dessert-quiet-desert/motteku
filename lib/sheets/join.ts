/**
 * 表示名は表ごとに確保し、参加者の鍵はハッシュだけを DB に持つ。
 */
import { hashLinkToken, newLinkToken } from "../access/link-token.ts";
import { isUniqueViolation } from "../db/errors.ts";
import type { Db } from "../db/client.ts";
import { claimStatements, type ClaimChange } from "../db/claims.ts";
import { participants } from "../db/schema.ts";

/** 名前が重なる場合も別のブラウザの参加者 ID には書かない。新しく発行した ID だけが batch の対象。 */
export async function joinWithClaims(
  db: Db,
  input: {
    participantToken: string;
    displayName: string;
    keyHash: string;
    changes: readonly ClaimChange[];
  },
): Promise<boolean[] | null> {
  const id = crypto.randomUUID();
  const now = Date.now();
  const insert = db.$client
    .prepare(
      `
      INSERT INTO participants (id, sheet_id, display_name, key_hash, created_at, updated_at)
      SELECT ?1, id, ?2, ?3, ?4, ?4 FROM sheets WHERE participant_token = ?5
    `,
    )
    .bind(id, input.displayName, input.keyHash, now, input.participantToken);
  const cleanup = db.$client
    .prepare("DELETE FROM participants WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM claims WHERE participant_id = ?1)")
    .bind(id);
  try {
    const results = await db.$client.batch([insert, ...claimStatements(db, id, input.changes), cleanup]);
    if (!results[0]?.meta.changes) return null;
    return results.slice(1, -1).map((r) => r.meta.changes > 0);
  } catch (error) {
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}

/** 同じ表に同じ表示名の参加者がいれば、書かずに null（判定は一意制約。同時に同じ名前で参加しても片方だけが通る）。 */
export async function insertParticipant(
  db: Db,
  input: { sheetId: string; displayName: string },
): Promise<{ id: string; key: string } | null> {
  const id = crypto.randomUUID();
  const key = newLinkToken();
  const result = await db
    .insert(participants)
    .values({
      id,
      sheetId: input.sheetId,
      displayName: input.displayName,
      keyHash: await hashLinkToken(key),
    })
    .onConflictDoNothing({ target: [participants.sheetId, participants.displayName] })
    .run();
  return result.meta.changes > 0 ? { id, key } : null;
}
