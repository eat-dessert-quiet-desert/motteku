/**
 * 環境の選び方（cloudflare.config.ts）。本番の D1 の id はコミットせず .env から読むので、
 * 無いまま本番の設定を作れてしまうと、手元の id か空の id でデプロイが進む。
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import config, {
  environmentOf,
  LOCAL_D1_ID,
  PRODUCTION_D1_ID_VAR,
  WEB_ANALYTICS_TOKEN_VAR,
} from "../cloudflare.config.ts";

const SAMPLE_ID = "00000000-0000-4000-8000-000000000000";

function evaluate(mode: string | undefined) {
  return config({ mode, isPreview: false }).worker.env;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("環境の選び方", () => {
  it("本番は mode が production のときだけ", () => {
    expect(environmentOf("production")).toBe("production");
    for (const mode of [undefined, "development", "local-build", "preview", "Production"]) {
      expect(environmentOf(mode), String(mode)).toBe("local");
    }
  });

  it("手元は手元の D1 を使い、.env に本番の id があっても読まない", () => {
    vi.stubEnv(PRODUCTION_D1_ID_VAR, SAMPLE_ID);
    for (const mode of [undefined, "development", "local-build"]) {
      const env = evaluate(mode);
      expect(env.DB.id).toBe(LOCAL_D1_ID);
      expect(env.APP_ENV.value).toBe("local");
    }
  });

  it("本番は .env の id を使う", () => {
    vi.stubEnv(PRODUCTION_D1_ID_VAR, ` ${SAMPLE_ID}\n`);
    const env = evaluate("production");
    expect(env.DB.id).toBe(SAMPLE_ID);
    expect(env.APP_ENV.value).toBe("production");
  });

  it("本番で id が無い・形が違うときは止まる", () => {
    vi.stubEnv(PRODUCTION_D1_ID_VAR, "");
    expect(() => evaluate("production")).toThrow(/PRODUCTION_D1_ID が無い/);
    vi.stubEnv(PRODUCTION_D1_ID_VAR, "not-a-uuid");
    expect(() => evaluate("production")).toThrow(/UUID の形でない/);
  });

  it("アクセス解析の token は本番だけ .env から渡し、無ければ空（ビーコンを出さない）", () => {
    vi.stubEnv(PRODUCTION_D1_ID_VAR, SAMPLE_ID);
    vi.stubEnv(WEB_ANALYTICS_TOKEN_VAR, " sample-token\n");
    expect(evaluate("production").WEB_ANALYTICS_TOKEN.value).toBe("sample-token");
    expect(evaluate(undefined).WEB_ANALYTICS_TOKEN.value).toBe("");
    vi.stubEnv(WEB_ANALYTICS_TOKEN_VAR, "");
    expect(evaluate("production").WEB_ANALYTICS_TOKEN.value).toBe("");
  });

  it("vinext の既定の例外ログを止めている（onRequestError を唯一の口にする）", () => {
    expect(evaluate(undefined).VINEXT_QUIET.value).toBe("1");
  });
});
