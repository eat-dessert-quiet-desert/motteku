import { and, count, eq, sql } from "drizzle-orm";
import { claimedForItem } from "../db/claims.ts";
import type { Db } from "../db/client.ts";
import { unchangedUpdate } from "../db/revision.ts";
import { items } from "../db/schema.ts";
import { MAX_ITEMS } from "./input.ts";
import type { ItemEdit } from "./item-edits.ts";
import { itemRows } from "./queries.ts";

function editStatement(db: Db, sheetId: string, edit: ItemEdit) {
  const { id, revision, name, required } = edit;
  const scope = eq(items.sheetId, sheetId);
  const sheetSize = db.select({ n: count() }).from(items).where(scope);
  if (edit.kind === "remove") {
    return db
      .delete(items)
      .where(
        and(
          scope,
          eq(items.id, id),
          eq(items.revision, revision),
          sql`(${claimedForItem(db)}) = 0`,
          sql`(${sheetSize}) > 1`,
        ),
      );
  }
  if (edit.kind === "change") {
    return unchangedUpdate(db, {
      table: items,
      id,
      revision,
      set: { name, required },
      additionalWhere: and(scope, sql`(${claimedForItem(db)}) <= ${required}`),
    });
  }
  const now = Date.now();
  return db
    .insert(items)
    .select(
      sql`select ${id}, ${sheetId}, ${name}, ${required},
    coalesce(max(${items.position}), -1) + 1, 1, ${now}, ${now} from ${items}
    where ${scope} having ${count()} < ${MAX_ITEMS}`,
    )
    .onConflictDoNothing();
}

/** DB でも各文の実行時に件数・版・引き受けを照合する。再送で成立済みの行には書き込まない。 */
export async function saveItemEdits(db: Db, sheetId: string, edits: readonly ItemEdit[]): Promise<string[]> {
  if (!edits.length) return [];
  const current = await itemRows(db, sheetId, null);
  const byId = new Map(current.map((item) => [item.id, item]));
  const pending: ItemEdit[] = [];
  const conflicts: string[] = [];
  for (const edit of edits) {
    const row = byId.get(edit.id);
    if (!row && edit.kind === "remove") continue;
    if (row && edit.kind !== "remove" && row.name === edit.name && row.required === edit.required) continue;
    if (
      edit.kind === "add"
        ? row
        : !row || row.revision !== edit.revision || row.claimed > (edit.kind === "remove" ? 0 : edit.required)
    ) {
      conflicts.push(edit.name);
    } else {
      pending.push(edit);
    }
  }
  if (conflicts.length) return conflicts;
  const adds = pending.filter((edit) => edit.kind === "add");
  const removes = pending.filter((edit) => edit.kind === "remove");
  const size = current.length + adds.length - removes.length;
  if (size < 1 || size > MAX_ITEMS) return pending.map((e) => e.name);
  // 50件をすべて入れ替える場合も、一度も0件や51件にしない。
  const earlyRemoves = removes.slice(0, current.length - 1);
  const earlyAdds = adds.slice(0, MAX_ITEMS - current.length + earlyRemoves.length);
  const ordered = [
    ...earlyRemoves,
    ...earlyAdds,
    ...removes.slice(earlyRemoves.length),
    ...adds.slice(earlyAdds.length),
    ...pending.filter((edit) => edit.kind === "change"),
  ];
  const [first, ...rest] = ordered.map((edit) => editStatement(db, sheetId, edit));
  if (!first) return [];
  const results = await db.batch([first, ...rest]);
  return ordered.filter((_, i) => !results[i]?.meta.changes).map((e) => e.name);
}
