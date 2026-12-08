import { describe, expect, it } from "vitest";
import { originOf } from "./href.ts";

describe("リクエストの起点", () => {
  it("プロトコルの見出しがあればそれを使う", () => {
    expect(originOf("motteku.example.com", "https")).toBe("https://motteku.example.com");
    expect(originOf("localhost:4173", "https")).toBe("https://localhost:4173");
    expect(originOf("motteku.example.com", "http")).toBe("http://motteku.example.com");
  });

  it("見出しが無い・知らない値なら、手元（ループバック）は http、ほかは https", () => {
    for (const host of ["localhost", "localhost:5173", "127.0.0.1:8787", "[::1]:5173"]) {
      expect(originOf(host, null), host).toBe(`http://${host}`);
    }
    expect(originOf("motteku.example.com", null)).toBe("https://motteku.example.com");
    expect(originOf("localhost.example.com", null)).toBe("https://localhost.example.com");
    expect(originOf("motteku.example.com", "javascript")).toBe("https://motteku.example.com");
  });
});
