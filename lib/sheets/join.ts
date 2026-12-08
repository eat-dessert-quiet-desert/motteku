/**
 * 表示名は表ごとに確保し、参加者の鍵はハッシュだけを DB に持つ。
 */
import { and, eq, notExists } from "drizzle-orm";
import { hashLinkToken, newLinkToken } from "../access/link-token.ts";
import { isUniqueViolation } from "../db/errors.ts";
import type { Db } from "../db/client.ts";
import { claimStatements, type ClaimChange } from "../db/claims.ts";
import { claims, participants } from "../db/schema.ts";

function participantInsert(db: Db, input: { id: string; sheetId: string; displayName: string; keyHash: string }) {
  return db.insert(participants).values(input);
}

/** 名前が重なる場合も別のブラウザの参加者 ID には書かない。新しく発行した ID だけが batch の対象。 */
export async function joinWithClaims(
  db: Db,
  input: {
    sheetId: string;
    displayName: string;
    key: string;
    changes: readonly ClaimChange[];
  },
): Promise<boolean[] | null> {
  const id = crypto.randomUUID();
  const insert = participantInsert(db, {
    id,
    sheetId: input.sheetId,
    displayName: input.displayName,
    keyHash: await hashLinkToken(input.key),
  });
  const cleanup = db
    .delete(participants)
    .where(
      and(
        eq(participants.id, id),
        notExists(db.select({ id: claims.id }).from(claims).where(eq(claims.participantId, id))),
      ),
    );
  try {
    const results = await db.batch([insert, ...claimStatements(db, id, input.changes), cleanup]);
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
  const result = await participantInsert(db, {
    id,
    sheetId: input.sheetId,
    displayName: input.displayName,
    keyHash: await hashLinkToken(key),
  })
    .onConflictDoNothing({ target: [participants.sheetId, participants.displayName] })
    .run();
  return result.meta.changes > 0 ? { id, key } : null;
}
