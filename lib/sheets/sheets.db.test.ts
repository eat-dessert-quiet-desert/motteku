import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashLinkToken } from "../access/link-token.ts";
import { findSheetIdByOrganizerToken } from "../access/sheet-lookup.ts";
import { setClaim } from "../db/claims.ts";
import { participants } from "../db/schema.ts";
import { startTestDb, type TestDb } from "../testing/d1.ts";
import { insertSheet } from "./create.ts";
import { organizerView } from "./queries.ts";

let t: TestDb;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.dispose();
});

describe("表を作って幹事のリンクで開く", () => {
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
