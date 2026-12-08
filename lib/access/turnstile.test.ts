import { afterEach, expect, it, vi } from "vitest";
import { CREATE_CHALLENGE_ACTION, verifyCreationToken } from "./turnstile.ts";

afterEach(() => vi.unstubAllGlobals());

it("確認結果の成功・用途・ホストをすべて照合する", async () => {
  const accepted = { success: true, action: CREATE_CHALLENGE_ACTION, hostname: "example.com" };
  const submit = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", submit);
  for (const [body, ok] of [
    [accepted, true],
    [{ ...accepted, hostname: "example.org" }, false],
    [{ ...accepted, action: "another" }, false],
    [{ success: false }, false],
    [null, false],
  ] as const) {
    submit.mockResolvedValueOnce(Response.json(body));
    expect(await verifyCreationToken("response", "sample", "example.com")).toBe(ok);
  }
  submit.mockRejectedValueOnce(new Error("接続不可"));
  expect(await verifyCreationToken("response", "sample", "example.com")).toBe(false);
});

it("トークン・秘密鍵が無ければ外部に送らない", async () => {
  const submit = vi.fn();
  vi.stubGlobal("fetch", submit);
  for (const token of [null, "", "a".repeat(2049)]) {
    expect(await verifyCreationToken(token, "sample", "example.com")).toBe(false);
  }
  expect(await verifyCreationToken("response", "", "example.com")).toBe(false);
  expect(submit).not.toHaveBeenCalled();
});
