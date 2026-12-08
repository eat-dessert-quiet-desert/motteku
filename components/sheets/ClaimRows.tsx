/**
 * 参加者が品目ごとに引き受ける数を決める行。埋まり具合は幹事のページと同じ行（ItemProgress）で見せ、− / ＋ で自分の数を決める。
 * 増やせるのは残り（必要数 − ほかの参加者の分）まで。ほかの参加者で埋まった品目は、数量欄を出さない。
 * 欄の名前は lib/sheets/input.ts と揃える。
 */
"use client";
import { useState } from "react";
import { CLAIM_FIELDS } from "../../lib/sheets/input.ts";
import { Stepper } from "../Stepper.tsx";
import { ItemProgress } from "./ItemProgress.tsx";

export interface ClaimRow {
  readonly id: string;
  readonly name: string;
  readonly required: number;
  /** 全員の引き受けの合計（自分の分を含む）。 */
  readonly claimed: number;
  /** そのうち保存済みの自分の分。 */
  readonly mine: number;
  readonly revision: number;
}

export function ClaimRows({ items }: { items: readonly ClaimRow[] }) {
  // 決めかけの数（品目の id → 数）。触っていない品目は保存済みの自分の数のまま。
  const [picked, setPicked] = useState<ReadonlyMap<string, number>>(new Map());

  return (
    <fieldset className="sheet-rows flex flex-col gap-2">
      <legend className="sr-only">品目と引き受ける数</legend>
      <input type="hidden" name={CLAIM_FIELDS.rows} value={items.length} />
      <ul className="flex flex-col gap-2">
        {items.map((item, i) => {
          const others = item.claimed - item.mine;
          const max = item.required - others;
          // 画面を出し直して残りが減っていたら、決めかけの数を残りまでに丸める。
          const quantity = Math.min(picked.get(item.id) ?? item.mine, max);
          return (
            <li key={item.id}>
              <input type="hidden" name={CLAIM_FIELDS.itemId(i)} value={item.id} />
              <input type="hidden" name={CLAIM_FIELDS.itemRevision(i)} value={item.revision} />
              {max === 0 && <input type="hidden" name={CLAIM_FIELDS.itemQuantity(i)} value={0} />}
              <ItemProgress
                name={item.name}
                required={item.required}
                claimed={item.claimed}
                preview={others + quantity}
                action={
                  max > 0 && (
                    <Stepper
                      name={CLAIM_FIELDS.itemQuantity(i)}
                      subject={item.name + "を"}
                      label="引き受ける数"
                      value={quantity}
                      min={0}
                      max={max}
                      onChange={(n) => setPicked((p) => new Map(p).set(item.id, n))}
                    />
                  )
                }
              />
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
