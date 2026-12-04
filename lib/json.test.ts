import { describe, expect, expectTypeOf, it } from "vitest";
import { isJsonArray, parseJson, toJsonArray, toJsonObject } from "./json.ts";

describe("parseJson", () => {
  it("壊れた JSON は undefined、null はそのまま null", () => {
    expect(parseJson("{")).toBeUndefined();
    expect(parseJson("")).toBeUndefined();
    expect(parseJson("null")).toBeNull();
    expect(parseJson('{"a":[1]}')).toEqual({ a: [1] });
  });

  it("戻り値は any ではなく unknown", () => {
    expectTypeOf(parseJson("1")).toEqualTypeOf<unknown>();
  });
});

describe("配列とオブジェクトの読み取り", () => {
  it("isJsonArray は要素を unknown のまま絞る", () => {
    const v: unknown = parseJson("[1]");
    if (!isJsonArray(v)) throw new Error("配列のはず");
    expectTypeOf(v).toEqualTypeOf<readonly unknown[]>();
  });

  it("toJsonArray は配列でなければ空配列", () => {
    expect(toJsonArray([1, "a"])).toEqual([1, "a"]);
    for (const v of [null, undefined, "a", 1, { 0: "a" }]) expect(toJsonArray(v)).toEqual([]);
  });

  it("toJsonObject は配列・null・プリミティブ・関数を空オブジェクトにする", () => {
    expect(toJsonObject({ a: 1 })).toEqual({ a: 1 });
    for (const v of [null, undefined, [1], "a", 1, () => 1]) expect(toJsonObject(v)).toEqual({});
  });
});
