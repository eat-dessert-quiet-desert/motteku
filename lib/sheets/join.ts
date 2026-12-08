/**
 * 参加者を作る。表示名だけで参加でき、自分の回答を直すための値は作った参加者に1回だけ返す（DB にはハッシュだけを持つ）。
 * 返した値をブラウザに持たせるのは入口（lib/access/participant-key.ts）。
 */
import { and, eq } from "drizzle-orm";
import { hashLinkToken, newLinkToken } from "../access/link-token.ts";
import type { Db } from "../db/client.ts";
import { participants } from "../db/schema.ts";

/** 同じ表に同じ表示名の参加者がいれば、書かずに null（判定は一意制約。同時に同じ名前で参加しても片方だけが通る）。 */
export async function insertParticipant(
  db: Db,
  input: { sheetId: string; displayName: string },
): Promise<{ id: string; key: string } | null> {
  const id = crypto.randomUUID();
  const key = newLinkToken();
  const result = await db
    .insert(participants)
    .values({ id, sheetId: input.sheetId, displayName: input.displayName, keyHash: await hashLinkToken(key) })
    .onConflictDoNothing({ target: [participants.sheetId, participants.displayName] })
    .run();
  return result.meta.changes > 0 ? { id, key } : null;
}

/** 参加した直後の引き受けが1つも書けなかったときに、作ったばかりの参加者を取り消す（引き受けの無い行と表示名を残さない）。 */
export async function removeParticipant(db: Db, input: { sheetId: string; participantId: string }): Promise<void> {
  await db
    .delete(participants)
    .where(and(eq(participants.id, input.participantId), eq(participants.sheetId, input.sheetId)));
}
