import { describe, expect, it } from "vitest";
import { errorChain } from "./error-chain.ts";

describe("errorChain", () => {
  it("cause を最上位から順に並べる", () => {
    const inner = new Error("inner");
    const outer = new Error("outer", { cause: inner });
    expect(errorChain(outer)).toEqual([outer, inner]);
  });

  it("Error でない cause は並べるが、その先は辿らない", () => {
    const e = new Error("outer", { cause: "text" });
    expect(errorChain(e)).toEqual([e, "text"]);
    expect(errorChain("only")).toEqual(["only"]);
  });

  it("循環しても上限で止まる", () => {
    const e = new Error("loop");
    e.cause = e;
    expect(errorChain(e)).toHaveLength(5);
  });

  it("何も無ければ空", () => {
    expect(errorChain(undefined)).toEqual([]);
  });
});
