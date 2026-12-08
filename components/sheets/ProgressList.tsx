import type { ItemRow } from "../../lib/sheets/queries.ts";
import { Heading } from "../Heading.tsx";
import { ItemProgress } from "./ItemProgress.tsx";

export function ProgressList({ items, full = false }: { items: readonly ItemRow[]; full?: boolean }) {
  return (
    <section className="grid min-w-0 gap-3">
      <Heading level={2} icon={full ? "done" : "sheet"}>
        {full ? "すべて引き受け済み" : "品目の状況"}
      </Heading>
      <ul className="grid gap-2" aria-label="品目">
        {items.map((item) => (
          <li key={item.id}>
            <ItemProgress name={item.name} required={item.required} claimed={item.claimed} />
          </li>
        ))}
      </ul>
    </section>
  );
}
