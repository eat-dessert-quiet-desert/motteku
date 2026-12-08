/**
 * 必要数を超えない書き込み（仕様 db の DB8 を D1 に読み替えたもの）。
 *
 * 「残りを読んで足りるか判定 → 書く」と2文に分けると、同時に引き受けた2人が同じ残りを読んで両方通り、必要数を超える。
 * D1（SQLite）は1文ずつ直列に流すので、判定を同じ文の `WHERE` に入れれば割り込まれない。行ロックもトランザクションも要らない。
 * 書けなかった（0行）ときは false を返し、呼び出し側が「先に埋まった」「画面が古い」として画面を出し直す。
 *
 * 品目は版（`items.revision`）を持つ。どちらの書き込みも画面に読み込んだ時点の品目の版を受け、版が違えば書かない（lib/db/revision.ts）。
 */
import { and, eq, ne, sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { saveIfUnchanged } from "./revision.ts";
import { claims, items, participants } from "./schema.ts";

function assertPositiveInt(name: string, n: number): void {
  if (!Number.isSafeInteger(n) || n <= 0) throw new RangeError(`${name} は1以上の整数（${n}）`);
}

/**
 * 参加者が品目を `quantity` 個引き受ける（既に引き受けていれば数を置き換える）。
 * 他の参加者の引き受けと合わせて必要数を超えるとき、品目と参加者が別の表のとき、
 * 参加者が見た後に幹事が品目を直した（`itemRevision` が違う）ときは書かずに false。
 *
 * 引き受けの行は版を持たない。直せるのはその参加者だけで（参加者の値はそのブラウザだけが持つ）、他人の入力を上書きしないため。
 */
export async function setClaim(
  db: Db,
  input: { itemId: string; itemRevision: number; participantId: string; quantity: number },
): Promise<boolean> {
  const { itemId, itemRevision, participantId, quantity } = input;
  assertPositiveInt("quantity", quantity);
  assertPositiveInt("itemRevision", itemRevision);
  const now = Date.now();
  const othersTotal = db
    .select({ total: sql`coalesce(sum(${claims.quantity}), 0)` })
    .from(claims)
    .where(and(eq(claims.itemId, itemId), ne(claims.participantId, participantId)));
  const result = await db
    .insert(claims)
    .select(
      db
        .select({
          id: sql`${crypto.randomUUID()}`.as("id"),
          itemId: items.id,
          participantId: participants.id,
          quantity: sql`${quantity}`.as("quantity"),
          createdAt: sql`${now}`.as("created_at"),
          updatedAt: sql`${now}`.as("updated_at"),
        })
        .from(items)
        .innerJoin(participants, eq(participants.sheetId, items.sheetId))
        .where(
          and(
            eq(items.id, itemId),
            eq(items.revision, itemRevision),
            eq(participants.id, participantId),
            sql`${items.required} >= ${quantity} + (${othersTotal})`,
          ),
        ),
    )
    .onConflictDoUpdate({
      target: [claims.itemId, claims.participantId],
      set: { quantity, updatedAt: new Date(now) },
    })
    .run();
  return result.meta.changes > 0;
}

/** 幹事が必要数を変える。既に引き受けられた数の合計を下回るとき、幹事が見た後に品目が直された（`revision` が違う）ときは書かずに false。 */
export async function setRequired(
  db: Db,
  input: { itemId: string; revision: number; required: number },
): Promise<boolean> {
  const { itemId, revision, required } = input;
  assertPositiveInt("required", required);
  const claimedTotal = db
    .select({ total: sql`coalesce(sum(${claims.quantity}), 0)` })
    .from(claims)
    .where(eq(claims.itemId, items.id));
  return saveIfUnchanged(db, {
    table: items,
    where: and(eq(items.id, itemId), sql`${required} >= (${claimedTotal})`),
    revision,
    set: { required },
  });
}
