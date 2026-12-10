/**
 * 必要数を超えない書き込み（仕様 db の DB8 を D1 に読み替えたもの）。
 *
 * 「残りを読んで足りるか判定 → 書く」と2文に分けると、同時に引き受けた2人が同じ残りを読んで両方通り、必要数を超える。
 * D1（SQLite）は1文ずつ直列に流すので、判定を同じ文の `WHERE` に入れれば割り込まれない。行ロックもトランザクションも要らない。
 * 書けなかった（0行）ときは false を返し、呼び出し側が「先に埋まった」「画面が古い」として画面を出し直す。
 *
 * 品目は版（`items.revision`）を持つ。どちらの書き込みも画面に読み込んだ時点の品目の版を受け、版が違えば書かない（lib/db/revision.ts）。
 */
import { eq, sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { saveIfUnchanged } from "./revision.ts";
import { claims, items } from "./schema.ts";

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
export async function setClaim(db: Db, input: ClaimInput): Promise<boolean> {
  const result = await claimWrite(db, input, Date.now()).run();
  return result.meta.changes > 0;
}

export interface ClaimInput {
  readonly itemId: string;
  readonly itemRevision: number;
  readonly participantId: string;
  readonly quantity: number;
}

/** `setClaim` の1文。まとめて流す `saveClaims` と同じ文を使う。 */
function claimWrite(db: Db, input: ClaimInput, now: number, expectedMine: number | null = null) {
  const { itemId, itemRevision, participantId, quantity } = input;
  assertPositiveInt("quantity", quantity);
  assertPositiveInt("itemRevision", itemRevision);
  // 同じ文を単独でも batch でも使う。参加者や数量はリクエストごとにバインドする。
  // 再送は自分の数が既に希望数なら通し、別のタブが違う数に変えていれば断る。
  return db.$client
    .prepare(
      `
      INSERT INTO claims (id, item_id, participant_id, quantity, created_at, updated_at)
      SELECT ?1, i.id, p.id, ?4, ?5, ?5
      FROM items AS i JOIN participants AS p ON p.sheet_id = i.sheet_id
      WHERE i.id = ?2 AND p.id = ?3 AND i.revision = ?6
        AND (?7 IS NULL OR COALESCE((
          SELECT quantity FROM claims WHERE item_id = i.id AND participant_id = p.id
        ), 0) IN (?7, ?4))
        AND i.required >= ?4 + (
          SELECT COALESCE(SUM(quantity), 0) FROM claims WHERE item_id = i.id AND participant_id <> p.id
        )
      ON CONFLICT (item_id, participant_id) DO UPDATE
        SET quantity = excluded.quantity, updated_at = excluded.updated_at
    `,
    )
    .bind(crypto.randomUUID(), itemId, participantId, quantity, now, itemRevision, expectedMine);
}

/**
 * 参加者が複数の品目の数をまとめて決める。`quantity` が 0 の品目は引き受けを取り消す（行を消す）。
 * 品目ごとに書けたかを、渡した順で返す。書けなかった品目（`setClaim` と同じ理由）があっても、ほかの品目は書く。
 *
 * D1 の batch で1往復にする（品目の数だけ往復すると、無料プランの1リクエストあたりの問い合わせの上限に近づく）。
 * 判定は品目ごとの1文の `WHERE` にあるので、まとめても割り込まれない。取り消しは残りを増やすだけなので、版を見ずに通す。
 */
export async function saveClaims(
  db: Db,
  input: { participantId: string; changes: readonly ClaimChange[] },
): Promise<boolean[]> {
  if (!input.changes.length) return [];
  return (await db.$client.batch(claimStatements(db, input.participantId, input.changes))).map(
    (r) => r.meta.changes > 0,
  );
}

export type ClaimChange = Omit<ClaimInput, "participantId"> & { readonly expectedMine: number };

/** 初参加でも既存の参加者でも同じ照合と書き込みを batch で使う。 */
export function claimStatements(db: Db, participantId: string, changes: readonly ClaimChange[]) {
  const now = Date.now();
  return changes.map((c) =>
    c.quantity === 0
      ? db.$client
          .prepare("DELETE FROM claims WHERE item_id = ?1 AND participant_id = ?2 AND quantity = ?3")
          .bind(c.itemId, participantId, c.expectedMine)
      : claimWrite(db, { ...c, participantId }, now, c.expectedMine),
  );
}

/** 幹事が必要数を変える。既に引き受けられた数の合計を下回るとき、幹事が見た後に品目が直された（`revision` が違う）ときは書かずに false。 */
export async function setRequired(
  db: Db,
  input: { itemId: string; revision: number; required: number },
): Promise<boolean> {
  const { itemId, revision, required } = input;
  assertPositiveInt("required", required);
  return saveIfUnchanged(db, {
    table: items,
    id: itemId,
    additionalWhere: sql`${required} >= (${claimedForItem(db)})`,
    revision,
    set: { required },
  });
}

/** 更新対象の品目を参照する相関サブクエリ。 */
export function claimedForItem(db: Db) {
  return db
    .select({ total: sql`coalesce(sum(${claims.quantity}), 0)` })
    .from(claims)
    .where(eq(claims.itemId, items.id));
}
