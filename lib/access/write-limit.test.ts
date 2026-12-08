import { afterEach, expect, it, vi } from "vitest";
import { createSheet, claimItems } from "../sheets/actions.ts";
import { receiveCspReport } from "../csp/receive.ts";
import { hashLinkToken } from "./link-token.ts";
import { editItems } from "../sheets/edit-action.ts";
import { HUMAN_CHECK_FAILED, WRITE_LIMITED } from "../copy/errors.ts";

const state = vi.hoisted(() => ({
  create: vi.fn(),
  post: vi.fn(),
  report: vi.fn(),
  db: vi.fn(),
  h: new Headers({ host: "example.com", "cf-connecting-ip": "192.0.2.1" }),
}));
vi.mock("cloudflare:workers", () => ({
  env: {
    APP_ENV: "production",
    TURNSTILE_SECRET: "sample",
    CREATE_LIMIT: { limit: state.create },
    POST_LIMIT: { limit: state.post },
    CSP_LIMIT: { limit: state.report },
  },
}));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(state.h) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("../db/index.ts", () => ({ db: state.db }));
afterEach(() => vi.clearAllMocks());

it("作成・回答・CSP 報告を D1 に届く前に止め、編集と回答は同じ枠を使う", async () => {
  const denied = { success: false };
  for (const limit of [state.create, state.post, state.report]) limit.mockResolvedValue(denied);
  for (const action of [createSheet, claimItems]) {
    expect(await action(new FormData())).toEqual({ ok: false, message: WRITE_LIMITED });
  }
  expect(await editItems("表", new FormData())).toEqual({ ok: false, message: WRITE_LIMITED });
  const request = new Request("https://example.com/api/csp-report", { method: "POST", headers: state.h, body: "{}" });
  await receiveCspReport(request);
  expect(request.bodyUsed).toBe(false);
  expect(state.create).toHaveBeenCalledOnce();
  expect(state.post).toHaveBeenCalledTimes(2);
  expect(state.report).toHaveBeenCalledOnce();
  expect(state.report).toHaveBeenCalledWith({ key: await hashLinkToken("192.0.2.1") });
  expect(state.db).not.toHaveBeenCalled();
});

it("レート制限を通った本番の作成も認証がなければ書き込まない", async () => {
  state.create.mockResolvedValue({ success: true });
  const form = new FormData();
  for (const [key, value] of Object.entries({
    title: "集まり",
    rows: "1",
    "item-0-name": "器",
    "item-0-required": "1",
    "create-intent": "A".repeat(22),
  }))
    form.set(key, value);
  expect(await createSheet(form)).toEqual({ ok: false, message: HUMAN_CHECK_FAILED });
  expect(state.db).not.toHaveBeenCalled();
});
