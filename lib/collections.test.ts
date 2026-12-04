import { describe, expect, expectTypeOf, it } from "vitest";
import { countBy, groupBy, indexFirstBy, isAllowed } from "./collections.ts";

const rows = [
  { id: "a", kind: "food", n: 1 },
  { id: "b", kind: "drink", n: 2 },
  { id: "a", kind: "food", n: 3 },
];

describe("引き当て", () => {
  it("indexFirstBy は最初に一致した行を残す", () => {
    expect(indexFirstBy(rows, (r) => r.id).get("a")?.n).toBe(1);
  });

  it("countBy はキーごとの件数、出てこないキーは入らない", () => {
    const counts = countBy(rows, (r) => r.kind);
    expect([...counts]).toEqual([
      ["food", 2],
      ["drink", 1],
    ]);
    expect(counts.has("other")).toBe(false);
  });

  it("groupBy は元の並び順のまま束ねる", () => {
    expect(
      groupBy(rows, (r) => r.id)
        .get("a")
        ?.map((r) => r.n),
    ).toEqual([1, 3]);
    expect(groupBy([], (r: { id: string }) => r.id).size).toBe(0);
  });
});

describe("isAllowed", () => {
  const KINDS = ["food", "drink"] as const;

  it("許可値だけを通す", () => {
    expect(isAllowed(KINDS, "food")).toBe(true);
    for (const v of ["Food", "", null, undefined, 1, ["food"]]) expect(isAllowed(KINDS, v)).toBe(false);
  });

  it("通った値が区分値の型を持つ", () => {
    const v: unknown = "drink";
    if (!isAllowed(KINDS, v)) throw new Error("通るはず");
    expectTypeOf(v).toEqualTypeOf<"food" | "drink">();
  });
});
