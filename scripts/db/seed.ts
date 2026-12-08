/**
 * 手元の D1 に見本の表を足す（仕様 db の DB20 を D1 に読み替えたもの。docs/db.md「seed」）。`pnpm db:seed`。
 *
 * - 本体は `runSeed(db)`。scripts/db/seed.db.test.ts も同じ関数を流し、制約が許す形の端（scripts/db/seed-shapes.ts）を数える
 * - 入口が開くのは作業場所の手元の D1 だけ。Miniflare は Cloudflare の資源に繋がないので、本番へは流れない（本番へ seed は流さない）
 * - 書き込みはアプリの書き込み口（insertSheet・setRequired・setClaim・recordCspViolations）を通し、アプリが作らない行を作らない。
 *   参加者を作る口はまだ無い（#40）ので、そこだけ直に書く
 * - 流すたびに表を足す（消さない）。幹事用リンクの値は DB に残らないので、ここで出すパスから開く
 */
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { LOCAL_D1_ID } from "../../cloudflare.config.ts";
import { hashLinkToken, newLinkToken } from "../../lib/access/link-token.ts";
import { findSheetIdByOrganizerToken } from "../../lib/access/sheet-lookup.ts";
import { recordCspViolations } from "../../lib/csp/store.ts";
import { setClaim, setRequired } from "../../lib/db/claims.ts";
import { connect, type Db } from "../../lib/db/client.ts";
import { participants } from "../../lib/db/schema.ts";
import { organizerPath, participantPath } from "../../lib/href.ts";
import { insertSheet } from "../../lib/sheets/create.ts";
import { organizerView, type OrganizerView } from "../../lib/sheets/queries.ts";
import type { SheetInput } from "../../lib/sheets/input.ts";
import { REPO_ROOT, sourceFiles } from "../../lib/testing/sources.ts";

/** `cf` と dev サーバーが手元の資源を置く場所（`cf` の `--persist-to` の既定 `.cloudflare/state` の下の `v3`）。 */
const LOCAL_STATE = ".cloudflare/state/v3";

export interface SeededSheet {
  readonly title: string;
  readonly organizerPath: string;
  readonly participantPath: string;
}

type Item = OrganizerView["items"][number];

async function createSheet(db: Db, input: SheetInput) {
  const { organizerToken } = await insertSheet(db, input);
  const sheetId = await findSheetIdByOrganizerToken(db, organizerToken);
  const view = sheetId === null ? null : await organizerView(db, sheetId);
  if (sheetId === null || view === null) throw new Error(`作った表が読めない: ${input.title}`);
  const reload = async (): Promise<readonly Item[]> => (await organizerView(db, sheetId))?.items ?? [];
  const join = async (displayName: string) => {
    const keyHash = await hashLinkToken(newLinkToken());
    const [row] = await db
      .insert(participants)
      .values({ sheetId, displayName, keyHash })
      .returning({ id: participants.id });
    if (row === undefined) throw new Error(`参加者を作れない: ${displayName}`);
    return row.id;
  };
  const seeded: SeededSheet = {
    title: view.title,
    organizerPath: organizerPath(organizerToken),
    participantPath: participantPath(view.participantToken),
  };
  return { items: view.items, reload, join, seeded };
}

function itemNamed(items: readonly Item[], name: string): Item {
  const item = items.find((i) => i.name === name);
  if (item === undefined) throw new Error(`品目が無い: ${name}`);
  return item;
}

async function claim(db: Db, item: Item, participantId: string, quantity: number): Promise<void> {
  if (!(await setClaim(db, { itemId: item.id, itemRevision: item.revision, participantId, quantity })))
    throw new Error(`引き受けられない: ${item.name} を ${quantity}`);
}

/** 見本の表を足し、開くためのパスを返す。 */
export async function runSeed(db: Db): Promise<SeededSheet[]> {
  // 引き受けが進んだ表: 埋まった品目・途中の品目・誰も引き受けていない品目・幹事が直した品目と、何も引き受けていない参加者。
  const bbq = await createSheet(db, {
    title: "BBQ",
    items: [
      { name: "炭", required: 3 },
      { name: "紙皿", required: 20 },
      { name: "飲み物", required: 6 },
    ],
  });
  const plates = itemNamed(bbq.items, "紙皿");
  if (!(await setRequired(db, { itemId: plates.id, revision: plates.revision, required: 30 })))
    throw new Error("紙皿の必要数を直せない");
  const items = await bbq.reload();
  const yamada = await bbq.join("山田太郎");
  const sato = await bbq.join("佐藤花子");
  await bbq.join("鈴木一郎");
  await claim(db, itemNamed(items, "炭"), yamada, 2);
  await claim(db, itemNamed(items, "炭"), sato, 1);
  await claim(db, itemNamed(items, "紙皿"), sato, 10);

  // 配ったばかりの表: 参加者も引き受けも無い。
  const picnic = await createSheet(db, { title: "花見", items: [{ name: "敷物", required: 1 }] });

  // CSP の違反の報告（Report-Only）: 同じ違反が2回来て回数が足された行。
  const inline = { directive: "script-src-elem", blocked: "inline", page: "/o/[token]", source: "" };
  await recordCspViolations(db, [inline, inline]);
  return [bbq.seeded, picnic.seeded];
}

/** 手元の D1 が seed を流してよい状態か。問題があれば理由、無ければ null。 */
export function judgeLocal(applied: readonly string[], files: readonly string[]): string | null {
  const missing = files.map((f) => f.replace(/^migrations\//, "")).filter((f) => !applied.includes(f));
  if (applied.length === 0)
    return "手元の D1 にマイグレーションの記録が無い（置き場が違うか、まだ当てていない。pnpm db:migrate:local）";
  if (missing.length > 0)
    return `手元の D1 に当てていないマイグレーションがある: ${missing.join(", ")}（pnpm db:migrate:local）`;
  return null;
}

async function main(): Promise<void> {
  const mf = new Miniflare({
    ...convertV4MiniflareOptions({ modules: true, script: "export default {}", d1Databases: { DB: LOCAL_D1_ID } }),
    resourcePersistencePath: `${REPO_ROOT}${LOCAL_STATE}`,
  });
  try {
    const d1 = (await mf.getD1Database("DB")) as unknown as D1Database;
    const applied = await d1
      .prepare("select name from d1_migrations")
      .all<{ name: string }>()
      .then(
        (r) => r.results.map((row) => row.name),
        () => [],
      );
    const problem = judgeLocal(applied, sourceFiles({ roots: ["migrations"], ext: "sql" }));
    if (problem !== null) {
      console.error(`db:seed: ${problem}`);
      process.exitCode = 1;
      return;
    }
    for (const s of await runSeed(connect(d1)))
      console.error(`db:seed: ${s.title}  幹事 ${s.organizerPath}  参加 ${s.participantPath}`);
  } finally {
    await mf.dispose();
  }
}

if (import.meta.main) await main();
