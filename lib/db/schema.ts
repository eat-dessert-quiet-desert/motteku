/**
 * 持ち寄り表のスキーマ。変えたら `pnpm db:generate` で migrations/ に SQL を足し、生成された SQL を目視する（docs/db.md）。
 *
 * 呼び名は CLAUDE.md の「呼び名」。幹事が表（sheets）と品目（items）を作り、参加者（participants）が品目を引き受ける（claims）。
 */
import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { parentId, primaryId, revision, timestamps } from "./columns.ts";

/** 持ち寄り表。リンクの値は lib/access/link-token.ts で作る。 */
export const sheets = sqliteTable(
  "sheets",
  {
    id: primaryId(),
    title: text("title").notNull(),
    /** 幹事用リンクの値の SHA-256。値そのものは持たない（DB が漏れても幹事として操作できないように）。 */
    organizerTokenHash: text("organizer_token_hash").notNull().unique(),
    /** 参加用リンクの値。表を引く鍵なので値のまま持つ（漏れても見えるのは参加用リンクと同じ範囲）。 */
    participantToken: text("participant_token").notNull().unique(),
    ...timestamps(),
  },
  (t) => [index("sheets_updated_at").on(t.updatedAt)],
);

/** 品目と必要数。幹事が直し、参加者がそれを見て引き受けるので、版を持つ（UPDATE は lib/db/revision.ts の saveIfUnchanged だけ）。 */
export const items = sqliteTable(
  "items",
  {
    id: primaryId(),
    sheetId: parentId("sheet_id", () => sheets.id),
    name: text("name").notNull(),
    required: integer("required").notNull(),
    /** 表の中の並び順。 */
    position: integer("position").notNull(),
    ...revision(),
    ...timestamps(),
  },
  (t) => [check("items_required_positive", sql`${t.required} > 0`), index("items_sheet_id").on(t.sheetId, t.position)],
);

/** 参加者。表示名は表の中で重ならない。 */
export const participants = sqliteTable(
  "participants",
  {
    id: primaryId(),
    sheetId: parentId("sheet_id", () => sheets.id),
    displayName: text("display_name").notNull(),
    /** 自分の回答だけを直すための値の SHA-256。値はその参加者のブラウザだけが持つ。 */
    keyHash: text("key_hash").notNull().unique(),
    ...timestamps(),
  },
  (t) => [uniqueIndex("participants_sheet_display_name").on(t.sheetId, t.displayName)],
);

/** 引き受け。1人が1つの品目を引き受けるのは1行（数を変えるときはこの行を直す）。 */
export const claims = sqliteTable(
  "claims",
  {
    id: primaryId(),
    itemId: parentId("item_id", () => items.id),
    participantId: parentId("participant_id", () => participants.id),
    quantity: integer("quantity").notNull(),
    ...timestamps(),
  },
  (t) => [
    check("claims_quantity_positive", sql`${t.quantity} > 0`),
    uniqueIndex("claims_item_participant").on(t.itemId, t.participantId),
    index("claims_participant_id").on(t.participantId),
  ],
);

/**
 * CSP の違反の報告（lib/csp/）。「日（JST）・指令・ブロック先・画面・違反元の場所」が同じなら1行にまとめ、回数（hits）を足す。
 * 受け口は誰でも撃てるので、値は lib/csp/report.ts で語彙を絞ってから入れ、新しい行は1日の上限まで（lib/csp/store.ts）。
 */
export const cspReports = sqliteTable(
  "csp_reports",
  {
    id: primaryId(),
    /** JST の暦日（"YYYY-MM-DD"。lib/time.ts の `jstDayKey()`）。 */
    day: text("day").notNull(),
    directive: text("directive").notNull(),
    blocked: text("blocked").notNull(),
    /** 違反が起きた画面の経路の形（`/o/[token]`）。自オリジンでなければ `external`。 */
    page: text("page").notNull(),
    /** 違反元の場所（経路の形かビルド成果物のパスと行番号）。自オリジンでなければ空文字。 */
    source: text("source").notNull(),
    hits: integer("hits").notNull(),
    ...timestamps(),
  },
  (t) => [
    check("csp_reports_hits_positive", sql`${t.hits} > 0`),
    uniqueIndex("csp_reports_key").on(t.day, t.directive, t.blocked, t.page, t.source),
  ],
);
