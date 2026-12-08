import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashLinkToken } from "../access/link-token.ts";
import { findParticipantByKey, findSheetIdByParticipantToken } from "../access/participant-lookup.ts";
import { findSheetIdByOrganizerToken } from "../access/sheet-lookup.ts";
import { saveClaims, setClaim } from "../db/claims.ts";
import { participants } from "../db/schema.ts";
import { startTestDb, type TestDb } from "../testing/d1.ts";
import { insertSheet } from "./create.ts";
import { insertParticipant, joinWithClaims } from "./join.ts";
import { organizerView, participantView } from "./queries.ts";

let t: TestDb;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.dispose();
});

describe("表を作って幹事のリンクで開く", () => {
  it.each([1, 12, 13, 50])("%i 品目の順番と必要数を保つ", async (count) => {
    const items = Array.from({ length: count }, (_, i) => ({ name: `品目${i}`, required: i + 1 }));
    const { organizerToken } = await insertSheet(t.db, { title: "境界", items });
    const id = await findSheetIdByOrganizerToken(t.db, organizerToken);
    expect((await organizerView(t.db, id ?? ""))?.items.map(({ name, required }) => ({ name, required }))).toEqual(
      items,
    );
  });

  it("後半の品目が失敗したら表と先行する品目も残さない", async () => {
    const items = Array.from({ length: 14 }, (_, i) => ({ name: "皿", required: i === 13 ? 0 : 1 }));
    await expect(insertSheet(t.db, { title: "巻き戻し", items })).rejects.toThrow();
    expect(await t.d1.prepare("select id from sheets where title = '巻き戻し'").first()).toBeNull();
  });

  it("応答を失って再送しても同じ表になり、同じ鍵で入力を変えると拒否する", async () => {
    const input = { title: "再送", items: [{ name: "皿", required: 2 }] };
    const intent = "B".repeat(22);
    const responses = await Promise.all([insertSheet(t.db, input, intent), insertSheet(t.db, input, intent)]);
    expect(responses[0]).toEqual(responses[1]);
    expect(await t.d1.prepare("select count(*) as n from sheets where title = '再送'").first("n")).toBe(1);
    await expect(insertSheet(t.db, { ...input, title: "別の入力" }, intent)).rejects.toThrow();
    expect(await insertSheet(t.db, input)).not.toEqual(responses[0]);
  });

  it("作った表を幹事用リンクの値で引け、品目は並び順で残りの計算つきで読める", async () => {
    const { organizerToken } = await insertSheet(t.db, {
      title: "BBQ",
      items: [
        { name: "炭", required: 2 },
        { name: "お茶", required: 6 },
      ],
    });
    const sheetId = await findSheetIdByOrganizerToken(t.db, organizerToken);
    if (sheetId === null) throw new Error("作った表が幹事用リンクで引けない");
    const view = await organizerView(t.db, sheetId);
    expect(view?.title).toBe("BBQ");
    expect(view?.items.map((i) => [i.name, i.required, i.claimed])).toEqual([
      ["炭", 2, 0],
      ["お茶", 6, 0],
    ]);

    const [p] = await t.db
      .insert(participants)
      .values({ sheetId, displayName: "山田太郎", keyHash: crypto.randomUUID() })
      .returning();
    const tea = view?.items[1];
    if (p === undefined || tea === undefined) throw new Error("参加者か品目が作れない");
    expect(await setClaim(t.db, { itemId: tea.id, itemRevision: tea.revision, participantId: p.id, quantity: 4 })).toBe(
      true,
    );
    expect((await organizerView(t.db, sheetId))?.items[1]?.claimed).toBe(4);
  });

  it("値は DB にハッシュでしか残らず、違う値・形の合わない値では引けない", async () => {
    const { organizerToken } = await insertSheet(t.db, { title: "花見", items: [{ name: "敷物", required: 1 }] });
    const stored = await t.d1
      .prepare("select organizer_token_hash as h from sheets where title = '花見'")
      .first<{ h: string }>();
    expect(stored?.h).toBe(await hashLinkToken(organizerToken));
    expect(await findSheetIdByOrganizerToken(t.db, "A".repeat(22))).toBeNull();
    expect(await findSheetIdByOrganizerToken(t.db, "短い")).toBeNull();
  });
});

describe("参加用リンクで開いて引き受ける", () => {
  /** 表を作り、参加用リンクの値で引いた表の id と品目を返す。 */
  async function open(title: string) {
    const { organizerToken } = await insertSheet(t.db, {
      title,
      items: [
        { name: "炭", required: 2 },
        { name: "お茶", required: 6 },
      ],
    });
    const organizerSheetId = await findSheetIdByOrganizerToken(t.db, organizerToken);
    if (organizerSheetId === null) throw new Error("作った表が引けない");
    const organizer = await organizerView(t.db, organizerSheetId);
    if (organizer === null) throw new Error("作った表が読めない");
    const sheetId = await findSheetIdByParticipantToken(t.db, organizer.participantToken);
    if (sheetId === null) throw new Error("作った表が参加用リンクで引けない");
    return { sheetId, items: organizer.items, organizerToken };
  }

  it("参加用リンクの値で同じ表が引け、幹事用リンクの値・形の合わない値では引けない", async () => {
    const { sheetId, organizerToken } = await open("芋煮");
    expect(sheetId).toBe(await findSheetIdByOrganizerToken(t.db, organizerToken));
    expect(await findSheetIdByParticipantToken(t.db, organizerToken)).toBeNull();
    expect(await findSheetIdByParticipantToken(t.db, "短い")).toBeNull();
  });

  it("参加者は自分の値でだけ引け、値は DB にハッシュでしか残らない", async () => {
    const { sheetId } = await open("鍋");
    const other = await open("別の鍋");
    const joined = await insertParticipant(t.db, { sheetId, displayName: "山田太郎" });
    if (joined === null) throw new Error("参加できない");
    expect(await findParticipantByKey(t.db, sheetId, joined.key)).toEqual({ id: joined.id, displayName: "山田太郎" });
    expect(await findParticipantByKey(t.db, other.sheetId, joined.key)).toBeNull();
    expect(await findParticipantByKey(t.db, sheetId, "A".repeat(22))).toBeNull();
    expect(await findParticipantByKey(t.db, sheetId, "")).toBeNull();
    const [stored] = await t.db.select().from(participants).where(eq(participants.id, joined.id));
    expect(stored?.keyHash).toBe(await hashLinkToken(joined.key));
  });

  it("同じ表では同じ表示名で参加できず、別の表ならできる", async () => {
    const { sheetId } = await open("花火");
    const other = await open("別の花火");
    expect(await insertParticipant(t.db, { sheetId, displayName: "山田太郎" })).not.toBeNull();
    expect(await insertParticipant(t.db, { sheetId, displayName: "山田太郎" })).toBeNull();
    expect(await insertParticipant(t.db, { sheetId: other.sheetId, displayName: "山田太郎" })).not.toBeNull();
  });

  it("引き受けると残りが減り、自分の分はその参加者にだけ見える", async () => {
    const { sheetId, items } = await open("月見");
    const [coal, tea] = items;
    const a = await insertParticipant(t.db, { sheetId, displayName: "山田太郎" });
    const b = await insertParticipant(t.db, { sheetId, displayName: "鈴木花子" });
    if (coal === undefined || tea === undefined || a === null || b === null) throw new Error("用意できない");
    const change = (item: { id: string; revision: number }, quantity: number) => ({
      itemId: item.id,
      itemRevision: item.revision,
      expectedMine: 0,
      quantity,
    });
    await saveClaims(t.db, { participantId: a.id, changes: [change(coal, 1), change(tea, 4)] });
    await saveClaims(t.db, { participantId: b.id, changes: [change(tea, 2)] });

    const rows = async (participantId: string | null) =>
      (await participantView(t.db, sheetId, participantId))?.items.map((i) => [i.name, i.required, i.claimed, i.mine]);
    expect(await rows(a.id)).toEqual([
      ["炭", 2, 1, 1],
      ["お茶", 6, 6, 4],
    ]);
    expect(await rows(b.id)).toEqual([
      ["炭", 2, 1, 0],
      ["お茶", 6, 6, 2],
    ]);
    expect(await rows(null)).toEqual([
      ["炭", 2, 1, 0],
      ["お茶", 6, 6, 0],
    ]);
  });

  it("初参加の部分成功を復元でき、別の鍵では同じ名前を取得できない", async () => {
    const { sheetId, items } = await open("回復");
    const key = "R".repeat(22);
    const changes = items.map((r, i) => ({
      itemId: r.id,
      itemRevision: r.revision,
      expectedMine: 0,
      quantity: i === 0 ? 1 : 9,
    }));
    const input = { sheetId, key, displayName: "参加者", changes };
    expect(await joinWithClaims(t.db, input)).toEqual([true, false]);
    const joined = await findParticipantByKey(t.db, sheetId, key);
    expect((await participantView(t.db, sheetId, joined?.id ?? null))?.items.map((i) => i.mine)).toEqual([1, 0]);
    expect(await joinWithClaims(t.db, { ...input, key: "S".repeat(22) })).toBeNull();
    expect(await findParticipantByKey(t.db, sheetId, "S".repeat(22))).toBeNull();
  });

  it("初参加で全件競合、または DB 例外なら表示名を解放する", async () => {
    const { sheetId, items } = await open("原子性");
    const key = "T".repeat(22);
    const changes = items.map((r) => ({ itemId: r.id, itemRevision: r.revision, expectedMine: 0, quantity: 99 }));
    const input = { sheetId, key, displayName: "参加者", changes };
    expect(await joinWithClaims(t.db, input)).toEqual([false, false]);
    expect(await findParticipantByKey(t.db, sheetId, key)).toBeNull();
    await t.d1
      .prepare("CREATE TRIGGER reject_claim BEFORE INSERT ON claims BEGIN SELECT RAISE(ABORT, 'test failure'); END")
      .run();
    try {
      await expect(
        joinWithClaims(t.db, { ...input, changes: changes.map((c) => ({ ...c, quantity: 1 })) }),
      ).rejects.toThrow();
    } finally {
      await t.d1.prepare("DROP TRIGGER reject_claim").run();
    }
    expect(await findParticipantByKey(t.db, sheetId, key)).toBeNull();
    expect(await insertParticipant(t.db, input)).not.toBeNull();
  });
});
