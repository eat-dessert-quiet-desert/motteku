import { eq, sum } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDb, type TestDb } from "../testing/d1.ts";
import { saveClaims, setClaim, setRequired } from "./claims.ts";
import { isUniqueViolation } from "./errors.ts";
import { saveIfUnchanged } from "./revision.ts";
import { claims, items, participants, sheets } from "./schema.ts";

let t: TestDb;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.dispose();
});

/** 表を1つ作り、必要数 `required` の品目1つと、参加者 `people` 人を足す。テストごとに別の表を使う。 */
async function seed(required: number, people: number) {
  const [sheet] = await t.db
    .insert(sheets)
    .values({ title: "BBQ", organizerTokenHash: crypto.randomUUID(), participantToken: crypto.randomUUID() })
    .returning();
  if (sheet === undefined) throw new Error("表が作れない");
  const [item] = await t.db.insert(items).values({ sheetId: sheet.id, name: "炭", required, position: 0 }).returning();
  if (item === undefined) throw new Error("品目が作れない");
  const rows = Array.from({ length: people }, (_, i) => ({
    sheetId: sheet.id,
    displayName: `参加者${i}`,
    keyHash: crypto.randomUUID(),
  }));
  const ps = rows.length === 0 ? [] : await t.db.insert(participants).values(rows).returning();
  return { sheet, item, ps };
}

async function claimedTotal(itemId: string): Promise<number> {
  const [row] = await t.db
    .select({ total: sum(claims.quantity).mapWith(Number) })
    .from(claims)
    .where(eq(claims.itemId, itemId));
  return row?.total ?? 0;
}

/** 画面に読み込んだ時点の品目（id と版）で引き受ける。 */
const claim = (item: { id: string; revision: number }, participantId: string, quantity: number) =>
  setClaim(t.db, { itemId: item.id, itemRevision: item.revision, participantId, quantity });

async function currentItem(itemId: string) {
  const [row] = await t.db.select().from(items).where(eq(items.id, itemId));
  if (row === undefined) throw new Error("品目が無い");
  return row;
}

describe("引き受け（setClaim）", () => {
  it("残りの範囲なら書き、超えるなら書かない", async () => {
    const { item, ps } = await seed(3, 2);
    const [a, b] = ps;
    if (a === undefined || b === undefined) throw new Error("参加者が足りない");
    expect(await claim(item, a.id, 2)).toBe(true);
    expect(await claim(item, b.id, 2)).toBe(false);
    expect(await claim(item, b.id, 1)).toBe(true);
    expect(await claimedTotal(item.id)).toBe(3);
  });

  it("自分の数を置き換えるときは、自分の前の数を残りに数えない", async () => {
    const { item, ps } = await seed(3, 1);
    const [a] = ps;
    if (a === undefined) throw new Error("参加者が足りない");
    expect(await claim(item, a.id, 2)).toBe(true);
    expect(await claim(item, a.id, 3)).toBe(true);
    expect(await claim(item, a.id, 4)).toBe(false);
    const rows = await t.db.select().from(claims).where(eq(claims.itemId, item.id));
    expect(rows.map((r) => r.quantity)).toEqual([3]);
  });

  it("別の表の参加者は引き受けられない", async () => {
    const { item } = await seed(3, 0);
    const { ps } = await seed(3, 1);
    const [other] = ps;
    if (other === undefined) throw new Error("参加者が足りない");
    expect(await claim(item, other.id, 1)).toBe(false);
    expect(await claimedTotal(item.id)).toBe(0);
  });

  it("同時に引き受けても必要数を超えない", async () => {
    const { item, ps } = await seed(3, 8);
    const results = await Promise.all(ps.map((p) => claim(item, p.id, 1)));
    expect(results.filter(Boolean)).toHaveLength(3);
    expect(await claimedTotal(item.id)).toBe(3);
  });

  it("見た後に幹事が品目を直していたら、古い画面からは引き受けず、読み直した版なら通す", async () => {
    const { item, ps } = await seed(3, 1);
    const [a] = ps;
    if (a === undefined) throw new Error("参加者が足りない");
    expect(await setRequired(t.db, { itemId: item.id, revision: item.revision, required: 1 })).toBe(true);
    expect(await claim(item, a.id, 1)).toBe(false);
    expect(await claimedTotal(item.id)).toBe(0);
    expect(await claim(await currentItem(item.id), a.id, 1)).toBe(true);
  });

  it("引き受けても品目の版は進まない（幹事の画面を古くしない）", async () => {
    const { item, ps } = await seed(3, 1);
    const [a] = ps;
    if (a === undefined) throw new Error("参加者が足りない");
    expect(await claim(item, a.id, 1)).toBe(true);
    expect((await currentItem(item.id)).revision).toBe(item.revision);
  });

  it("0 以下・整数でない数と版は DB に問い合わせる前に弾く", async () => {
    const item = { id: "x", revision: 1 };
    await expect(claim(item, "y", 0)).rejects.toThrow(RangeError);
    await expect(claim(item, "y", 1.5)).rejects.toThrow(RangeError);
    await expect(claim({ id: "x", revision: 0 }, "y", 1)).rejects.toThrow(RangeError);
  });
});

describe("まとめて決める（saveClaims）", () => {
  /** 同じ表に品目をもう1つ足す。 */
  async function addItem(sheetId: string, required: number) {
    const [item] = await t.db.insert(items).values({ sheetId, name: "お茶", required, position: 1 }).returning();
    if (item === undefined) throw new Error("品目が作れない");
    return item;
  }
  const change = (item: { id: string; revision: number }, quantity: number) => ({
    itemId: item.id,
    itemRevision: item.revision,
    expectedMine: 0,
    quantity,
  });

  it("書けた品目は残し、先に埋まった品目だけ書かない", async () => {
    const { sheet, item, ps } = await seed(2, 2);
    const tea = await addItem(sheet.id, 6);
    const [a, b] = ps;
    if (a === undefined || b === undefined) throw new Error("参加者が足りない");
    expect(await claim(item, a.id, 2)).toBe(true);
    expect(await saveClaims(t.db, { participantId: b.id, changes: [change(item, 1), change(tea, 4)] })).toEqual([
      false,
      true,
    ]);
    expect([await claimedTotal(item.id), await claimedTotal(tea.id)]).toEqual([2, 4]);
  });

  it("0 は自分の引き受けだけを取り消し、残りが戻る", async () => {
    const { item, ps } = await seed(3, 2);
    const [a, b] = ps;
    if (a === undefined || b === undefined) throw new Error("参加者が足りない");
    expect(await saveClaims(t.db, { participantId: a.id, changes: [change(item, 2)] })).toEqual([true]);
    expect(await claim(item, b.id, 1)).toBe(true);
    expect(await saveClaims(t.db, { participantId: a.id, changes: [{ ...change(item, 0), expectedMine: 2 }] })).toEqual(
      [true],
    );
    const rows = await t.db.select().from(claims).where(eq(claims.itemId, item.id));
    expect(rows.map((r) => [r.participantId, r.quantity])).toEqual([[b.id, 1]]);
  });

  it("古いタブから同じ品目を変更・取消しても、先に保存した数が残る", async () => {
    const { item, ps } = await seed(5, 1);
    const first = ps[0];
    if (!first) throw new Error("参加者が足りない");
    const save = (expectedMine: number, quantity: number) =>
      saveClaims(t.db, {
        participantId: first.id,
        changes: [{ ...change(item, quantity), expectedMine }],
      });
    expect(await save(0, 1)).toEqual([true]);
    expect(await save(0, 1)).toEqual([true]); // 初回の応答だけ失って同じフォームを再送
    expect(await save(1, 2)).toEqual([true]);
    expect(await save(1, 3)).toEqual([false]);
    expect(await save(1, 0)).toEqual([false]);
    expect(await claimedTotal(item.id)).toBe(2);
  });

  it("変更が無ければ何も流さない", async () => {
    expect(await saveClaims(t.db, { participantId: "x", changes: [] })).toEqual([]);
  });
});

describe("必要数の変更（setRequired）", () => {
  it("追加条件を省いても指定した主キーの1行だけを更新する", async () => {
    const a = await seed(3, 0);
    const b = await seed(4, 0);
    expect(await saveIfUnchanged(t.db, { table: items, id: a.item.id, revision: 1, set: { required: 5 } })).toBe(true);
    expect((await currentItem(b.item.id)).required).toBe(4);
  });

  it("引き受けた合計を下回る数には変えない", async () => {
    const { item, ps } = await seed(5, 1);
    const [a] = ps;
    if (a === undefined) throw new Error("参加者が足りない");
    await claim(item, a.id, 3);
    expect(await setRequired(t.db, { itemId: item.id, revision: item.revision, required: 2 })).toBe(false);
    expect(await setRequired(t.db, { itemId: item.id, revision: item.revision, required: 3 })).toBe(true);
    const row = await currentItem(item.id);
    expect([row.required, row.revision]).toEqual([3, item.revision + 1]);
  });

  it("同じ版から2つの画面で直すと、先の1つだけが通り、後の1つは上書きしない", async () => {
    const { item } = await seed(5, 0);
    const results = await Promise.all(
      [4, 6].map((required) => setRequired(t.db, { itemId: item.id, revision: item.revision, required })),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    const row = await currentItem(item.id);
    expect(row.required).toBe(results[0] === true ? 4 : 6);
    expect(row.revision).toBe(item.revision + 1);
  });
});

describe("DB 制約", () => {
  it("必要数・引き受けの数が 0 以下の行は CHECK で落ちる", async () => {
    const { sheet, item, ps } = await seed(3, 1);
    const [a] = ps;
    if (a === undefined) throw new Error("参加者が足りない");
    await expect(
      t.db.insert(items).values({ sheetId: sheet.id, name: "皿", required: 0, position: 1 }),
    ).rejects.toThrow();
    await expect(t.db.insert(claims).values({ itemId: item.id, participantId: a.id, quantity: 0 })).rejects.toThrow();
  });

  it("同じ表で同じ表示名を足すと、drizzle が包んだ例外を isUniqueViolation が拾う", async () => {
    const { sheet } = await seed(3, 1);
    const err = await t.db
      .insert(participants)
      .values({ sheetId: sheet.id, displayName: "参加者0", keyHash: crypto.randomUUID() })
      .then(
        () => null,
        (e: unknown) => e,
      );
    expect(err).toBeInstanceOf(Error);
    expect(isUniqueViolation(err)).toBe(true);
  });

  it("表を消すと品目・参加者・引き受けも消える", async () => {
    const { sheet, item, ps } = await seed(3, 1);
    const [a] = ps;
    if (a === undefined) throw new Error("参加者が足りない");
    await claim(item, a.id, 1);
    await t.db.delete(sheets).where(eq(sheets.id, sheet.id));
    expect(await t.db.select().from(items).where(eq(items.sheetId, sheet.id))).toEqual([]);
    expect(await t.db.select().from(participants).where(eq(participants.sheetId, sheet.id))).toEqual([]);
    expect(await claimedTotal(item.id)).toBe(0);
  });

  it("時刻は Date で読める", async () => {
    const before = Date.now();
    const { sheet } = await seed(1, 0);
    expect(sheet.createdAt).toBeInstanceOf(Date);
    expect(sheet.createdAt.getTime()).toBeGreaterThanOrEqual(before);
  });
});
