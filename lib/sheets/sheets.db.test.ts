import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { hashLinkToken } from "../access/link-token.ts";
import { participantCredentials } from "../access/participant-lookup.ts";
import { participantSheetByToken } from "../access/queries.ts";
import { findSheetByOrganizerToken } from "../access/sheet-lookup.ts";
import { saveClaims, setClaim } from "../db/claims.ts";
import { participants } from "../db/schema.ts";
import { setupTestDb } from "../testing/d1-lifecycle.ts";
import { insertSheet } from "./create.ts";
import { insertParticipant, joinWithClaims } from "./join.ts";
import { saveItemEdits } from "./edit.ts";
import type { ItemEdit } from "./item-edits.ts";
import { itemRows, organizerViewByHash, participantViewByToken } from "./queries.ts";

const t = setupTestDb();

describe("表を作って幹事のリンクで開く", () => {
  it.each([1, 12, 13, 50])("%i 品目の順番と必要数を保つ", async (count) => {
    const items = Array.from({ length: count }, (_, i) => ({ name: `品目${i}`, required: i + 1 }));
    const { organizerToken } = await insertSheet(t.db, { title: "境界", items });
    const id = await findSheetByOrganizerToken(t.db, organizerToken);
    expect((await itemRows(t.db, id?.id ?? "")).map(({ name, required }) => ({ name, required }))).toEqual(items);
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
    const sheet = await findSheetByOrganizerToken(t.db, organizerToken);
    if (sheet === null) throw new Error("作った表が幹事用リンクで引けない");
    const sheetId = sheet.id;
    const rows = await itemRows(t.db, sheetId);
    expect(sheet.title).toBe("BBQ");
    expect(rows.map((i) => [i.name, i.required, i.claimed])).toEqual([
      ["炭", 2, 0],
      ["お茶", 6, 0],
    ]);

    const [p] = await t.db
      .insert(participants)
      .values({ sheetId, displayName: "山田太郎", keyHash: crypto.randomUUID() })
      .returning();
    const tea = rows[1];
    if (p === undefined || tea === undefined) throw new Error("参加者か品目が作れない");
    expect(await setClaim(t.db, { itemId: tea.id, itemRevision: tea.revision, participantId: p.id, quantity: 4 })).toBe(
      true,
    );
    expect((await itemRows(t.db, sheetId))[1]?.claimed).toBe(4);
  });

  it("値は DB にハッシュでしか残らず、違う値・形の合わない値では引けない", async () => {
    const { organizerToken } = await insertSheet(t.db, { title: "花見", items: [{ name: "敷物", required: 1 }] });
    const stored = await t.d1
      .prepare("select organizer_token_hash as h from sheets where title = '花見'")
      .first<{ h: string }>();
    expect(stored?.h).toBe(await hashLinkToken(organizerToken));
    expect(await findSheetByOrganizerToken(t.db, "A".repeat(22))).toBeNull();
    expect(await findSheetByOrganizerToken(t.db, "短い")).toBeNull();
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
    const organizer = await findSheetByOrganizerToken(t.db, organizerToken);
    if (organizer === null) throw new Error("作った表が読めない");
    const sheet = await participantViewByToken(t.db, organizer.participantToken, null);
    if (!sheet) throw new Error("参加用リンクで表が読めない");
    expect(sheet).toMatchObject({ title, displayName: null });
    return {
      sheetId: organizer.id,
      participantToken: organizer.participantToken,
      items: sheet.items,
      organizerToken,
    };
  }

  it("幹事の照合で表と数量を読み、品目がない表と一致しないリンクを区別する", async () => {
    const sheet = await open("幹事の照合");
    const hash = await hashLinkToken(sheet.organizerToken);
    const view = await organizerViewByHash(t.db, hash);
    expect(view?.participantToken).toBe(sheet.participantToken);
    expect(view?.items.map(({ name, claimed }) => [name, claimed])).toEqual([
      ["炭", 0],
      ["お茶", 0],
    ]);
    await t.d1.prepare("delete from items where sheet_id = ?").bind(sheet.sheetId).run();
    expect(await participantViewByToken(t.db, sheet.participantToken, null)).toEqual({
      title: "幹事の照合",
      displayName: null,
      items: [],
    });
    expect(await organizerViewByHash(t.db, hash)).toEqual({
      title: "幹事の照合",
      participantToken: sheet.participantToken,
      items: [],
    });
    expect(await organizerViewByHash(t.db, await hashLinkToken(sheet.participantToken))).toBeNull();
  });

  it("幹事の差分を再送でき、古い版・別表・回答を損ねる変更を防ぐ", async () => {
    const sheet = await open("編集");
    const other = await open("別の表");
    const [a, b] = sheet.items;
    if (!a || !b) throw new Error("品目がない");
    const add: ItemEdit = { kind: "add", id: crypto.randomUUID(), revision: 0, name: "紙皿", required: 3 };
    const change: ItemEdit = { ...a, kind: "change", name: "備長炭", required: 5 };
    const remove: ItemEdit = { ...b, kind: "remove" };
    const save = (edits: ItemEdit[]) => saveItemEdits(t.db, sheet.sheetId, edits);
    expect(await save([add, change, remove])).toEqual([]);
    expect(await save([add, change, remove])).toEqual([]);
    expect((await itemRows(t.db, sheet.sheetId)).map((r) => [r.name, r.required])).toEqual([
      ["備長炭", 5],
      ["紙皿", 3],
    ]);
    expect(await save([{ ...change, name: "古い版" }])).toEqual(["古い版"]);
    expect(await saveItemEdits(t.db, other.sheetId, [change])).toEqual(["備長炭"]);
    const participant = await insertParticipant(t.db, { sheetId: sheet.sheetId, displayName: "見本" });
    if (!participant) throw new Error("参加者がない");
    expect(await setClaim(t.db, { itemId: a.id, itemRevision: 2, participantId: participant.id, quantity: 3 })).toBe(
      true,
    );
    expect(await save([{ ...change, revision: 2, required: 2 }])).toEqual(["備長炭"]);
    expect(await save([{ ...change, revision: 2, kind: "remove" }])).toEqual(["備長炭"]);
  });

  it("空きが1件の表へ同時に追加しても上限を超えない", async () => {
    const sheet = await open("件数");
    const add = (): ItemEdit => ({ kind: "add", id: crypto.randomUUID(), revision: 0, name: "皿", required: 1 });
    expect(await saveItemEdits(t.db, sheet.sheetId, Array.from({ length: 47 }, add))).toEqual([]);
    const results = await Promise.all([add(), add()].map((e) => saveItemEdits(t.db, sheet.sheetId, [e])));
    expect(results.map((r) => r.length).sort()).toEqual([0, 1]);
    expect(await itemRows(t.db, sheet.sheetId)).toHaveLength(50);
  });
  it("参加用リンクの値で同じ表が引け、幹事用リンクの値・形の合わない値では引けない", async () => {
    const { sheetId, organizerToken } = await open("芋煮");
    expect(sheetId).toBe((await findSheetByOrganizerToken(t.db, organizerToken))?.id);
    expect(await participantViewByToken(t.db, organizerToken, null)).toBeNull();
    expect(await participantViewByToken(t.db, "短い", null)).toBeNull();
  });

  it("参加画面と回答の保存は、同じリンクと Cookie から同じ本人を決める", async () => {
    const sheet = await open("参加の照合");
    const other = await open("別表の照合");
    const joined = await insertParticipant(t.db, { sheetId: sheet.sheetId, displayName: "参加者" });
    if (!joined) throw new Error("参加できない");
    // 表示は participantViewByToken、保存は participantCredentials → participantSheetByToken（lib/sheets/submissions.ts）。
    const view = async (token: string, key: string | null) => {
      const page = await participantViewByToken(t.db, token, key);
      return page && { title: page.title, displayName: page.displayName };
    };
    const save = async (token: string, key: string | null) => {
      const credentials = await participantCredentials(token, key);
      const entry = credentials && (await participantSheetByToken(t.db, credentials.token, credentials.keyHash));
      return entry && { title: entry.title, displayName: entry.participant?.displayName ?? null };
    };
    const cases: [string, string, string | null, string | null][] = [
      ["本人の鍵", sheet.participantToken, joined.key, "参加者"],
      ["別の表の鍵", other.participantToken, joined.key, null],
      ["Cookie なし", sheet.participantToken, null, null],
      ["空の Cookie", sheet.participantToken, "", null],
      ["形の合う未登録の鍵", sheet.participantToken, "A".repeat(22), null],
      ["形の合わない鍵", sheet.participantToken, `${joined.key}!`, null],
    ];
    for (const [label, token, key, displayName] of cases) {
      const shown = await view(token, key);
      expect(shown?.displayName, label).toBe(displayName);
      expect(await save(token, key), label).toEqual(shown);
    }
    for (const token of ["X".repeat(22), sheet.organizerToken, "短い"]) {
      expect(await view(token, joined.key), token).toBeNull();
      expect(await save(token, joined.key), token).toBeNull();
    }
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
    const { sheetId, participantToken, items } = await open("月見");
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

    const rows = async (key: string | null) =>
      (await participantViewByToken(t.db, participantToken, key))?.items.map((i) => [
        i.name,
        i.required,
        i.claimed,
        i.mine,
      ]);
    expect(await rows(a.key)).toEqual([
      ["炭", 2, 1, 1],
      ["お茶", 6, 6, 4],
    ]);
    expect(await rows(b.key)).toEqual([
      ["炭", 2, 1, 0],
      ["お茶", 6, 6, 2],
    ]);
    expect(await rows(null)).toEqual([
      ["炭", 2, 1, 0],
      ["お茶", 6, 6, 0],
    ]);
  });

  it("初参加の部分成功を復元でき、別の鍵では同じ名前を取得できない", async () => {
    const { participantToken, items } = await open("回復");
    const key = "R".repeat(22);
    const changes = items.map((r, i) => ({
      itemId: r.id,
      itemRevision: r.revision,
      expectedMine: 0,
      quantity: i === 0 ? 1 : 9,
    }));
    const input = { participantToken, keyHash: await hashLinkToken(key), displayName: "参加者", changes };
    expect(await joinWithClaims(t.db, input)).toEqual([true, false]);
    const joined = await participantViewByToken(t.db, participantToken, key);
    expect(joined?.items.map((i) => i.mine)).toEqual([1, 0]);
    expect(await joinWithClaims(t.db, { ...input, keyHash: await hashLinkToken("S".repeat(22)) })).toBeNull();
    expect((await participantViewByToken(t.db, participantToken, "S".repeat(22)))?.displayName).toBeNull();
  });

  it("初回回答は参加用リンクと同じ表の品目だけに保存する", async () => {
    const sheet = await open("回答する表");
    const other = await open("別の表");
    const [item] = other.items;
    if (!item) throw new Error("品目が足りない");
    const key = "U".repeat(22);
    const input = {
      displayName: "参加者",
      keyHash: await hashLinkToken(key),
      changes: [{ itemId: item.id, itemRevision: item.revision, expectedMine: 0, quantity: 1 }],
    };
    expect(await joinWithClaims(t.db, { ...input, participantToken: sheet.organizerToken })).toBeNull();
    expect(await joinWithClaims(t.db, { ...input, participantToken: sheet.participantToken })).toEqual([false]);
    expect((await participantViewByToken(t.db, sheet.participantToken, key))?.displayName).toBeNull();
    expect((await itemRows(t.db, other.sheetId)).map((r) => r.claimed)).toEqual([0, 0]);
  });

  it("初参加で全件競合、または DB 例外なら表示名を解放する", async () => {
    const { sheetId, participantToken, items } = await open("原子性");
    const key = "T".repeat(22);
    const changes = items.map((r) => ({ itemId: r.id, itemRevision: r.revision, expectedMine: 0, quantity: 99 }));
    const input = { participantToken, keyHash: await hashLinkToken(key), displayName: "参加者", changes };
    expect(await joinWithClaims(t.db, input)).toEqual([false, false]);
    expect((await participantViewByToken(t.db, participantToken, key))?.displayName).toBeNull();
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
    expect((await participantViewByToken(t.db, participantToken, key))?.displayName).toBeNull();
    expect(await insertParticipant(t.db, { sheetId, displayName: input.displayName })).not.toBeNull();
  });
});
