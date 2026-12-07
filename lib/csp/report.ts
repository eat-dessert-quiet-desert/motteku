/**
 * CSP の違反の報告を読み、残してよい語彙だけにする。
 *
 * 受け口（app/api/csp-report/route.ts）は誰でも撃てる。記録は運営者が読むので、送り手が好きな文字列を置けないよう、
 * 残すものを次に絞る。
 *
 * - 指令: 方針（lib/csp/policy.ts）に載っているものと、その `-elem`・`-attr` だけ。知らない指令は報告ごと捨てる
 * - ブロック先: URL ならオリジンだけ、それ以外は決まった語（`inline`・`eval` …）、どちらでもなければ `other`
 * - 画面と違反元の場所: 自オリジンのときだけ、経路の形（`/o/[token]`）と行番号。クエリと実際のパスは残さない。
 *   共有リンクの値はパスに入り、DB にはハッシュしか置いていない（lib/request-error.ts と同じ考え）
 * - 拡張機能から出た違反は捨てる（アプリで直すものが無い）。1回の本文から読むのは `MAX_REPORTS` 件まで
 *
 * 読む形は `report-uri` の `{"csp-report": {…}}` と、Reporting API（`application/reports+json`）の配列の両方。
 */
import { toJsonArray, toJsonObject } from "../json.ts";
import { DIRECTIVES } from "./policy.ts";

/** 1回の本文から読む報告の数。 */
export const MAX_REPORTS = 20;

/** 残す1件。`source` は違反元の場所（自オリジンのときだけ。無ければ空文字）。 */
export interface CspViolation {
  readonly directive: string;
  readonly blocked: string;
  readonly page: string;
  readonly source: string;
}

/** 自オリジンでない画面（と読めない値）の置き換え。 */
export const EXTERNAL = "external";
/** 語彙に無い値の置き換え。 */
export const OTHER = "other";

const ALLOWED_DIRECTIVES: ReadonlySet<string> = new Set(
  Object.keys(DIRECTIVES).flatMap((d) => [d, `${d}-elem`, `${d}-attr`]),
);

/** ブラウザが blocked-uri に入れる、URL でない語。 */
const BLOCKED_KEYWORDS: ReadonlySet<string> = new Set([
  "inline",
  "eval",
  "wasm-eval",
  "data",
  "blob",
  "self",
  "trusted-types-policy",
  "trusted-types-sink",
]);

/** 拡張機能（と Safari が拡張機能の URL を伏せた形）のスキーム。 */
const EXTENSION_SCHEMES: ReadonlySet<string> = new Set([
  "chrome-extension:",
  "moz-extension:",
  "safari-extension:",
  "safari-web-extension:",
  "ms-browser-extension:",
  "webkit-masked-url:",
]);

/**
 * 画面の経路の形。app/ のページを足したらここに足す（足し忘れは `other` に落ちるだけで、値は残らない。
 * app/ のページが全部ここに当たることは lib/csp/report.test.ts が見る）。
 */
const ROUTES: readonly (readonly [RegExp, string])[] = [
  [/^\/$/, "/"],
  [/^\/o\/[^/]+\/?$/, "/o/[token]"],
  [/^\/s\/[^/]+\/?$/, "/s/[token]"],
];

/** 残すオリジンの長さの上限（ドメイン名は253文字まで。それより長いものは送り手の作り物）。 */
const MAX_ORIGIN = 300;

/** ビルド成果物のパス（ファイル名にハッシュが入るだけで、リンクの値は入らない）。 */
const STATIC_ASSET = /^\/_next\/static\/[A-Za-z0-9._/-]{1,200}$/;

/** 自オリジンのパスを残してよい形にする。 */
export function routeShape(pathname: string): string {
  if (STATIC_ASSET.test(pathname)) return pathname;
  return ROUTES.find(([re]) => re.test(pathname))?.[1] ?? OTHER;
}

function parseUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function isExtension(raw: string): boolean {
  const url = parseUrl(raw);
  return url !== null && EXTENSION_SCHEMES.has(url.protocol);
}

function directiveOf(effective: unknown, violated: unknown): string | null {
  const raw = typeof effective === "string" && effective !== "" ? effective : violated;
  if (typeof raw !== "string") return null;
  const name = raw.trim().split(/\s+/)[0] ?? "";
  return ALLOWED_DIRECTIVES.has(name) ? name : null;
}

function blockedOf(raw: unknown): string {
  if (typeof raw !== "string") return OTHER;
  if (BLOCKED_KEYWORDS.has(raw)) return raw;
  const url = parseUrl(raw);
  if (url === null) return OTHER;
  if (url.protocol === "data:") return "data";
  if (url.protocol === "blob:") return "blob";
  return /^(https?|wss?):$/.test(url.protocol) && url.origin.length <= MAX_ORIGIN ? url.origin : OTHER;
}

/** 自オリジンの URL なら経路の形、そうでなければ null。 */
function ownRoute(raw: unknown, origin: string): string | null {
  if (typeof raw !== "string") return null;
  const url = parseUrl(raw);
  return url !== null && url.origin === origin ? routeShape(url.pathname) : null;
}

function lineOf(raw: unknown): number | null {
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0 ? raw : null;
}

/** 1件の報告から読む値（`report-uri` と Reporting API でキーの綴りが違う）。 */
interface RawReport {
  readonly effective: unknown;
  readonly violated: unknown;
  readonly blocked: unknown;
  readonly document: unknown;
  readonly sourceFile: unknown;
  readonly line: unknown;
}

function rawReports(body: unknown): RawReport[] {
  const legacy = toJsonObject(body)["csp-report"];
  if (legacy !== undefined) {
    const r = toJsonObject(legacy);
    return [
      {
        effective: r["effective-directive"],
        violated: r["violated-directive"],
        blocked: r["blocked-uri"],
        document: r["document-uri"],
        sourceFile: r["source-file"],
        line: r["line-number"],
      },
    ];
  }
  return toJsonArray(body)
    .slice(0, MAX_REPORTS)
    .map(toJsonObject)
    .filter((r) => r.type === "csp-violation")
    .map((r) => {
      const b = toJsonObject(r.body);
      return {
        effective: b.effectiveDirective,
        violated: undefined,
        blocked: b.blockedURL,
        document: b.documentURL,
        sourceFile: b.sourceFile,
        line: b.lineNumber,
      };
    });
}

/**
 * 報告の本文（JSON を解析した値）から、残してよい違反だけを返す。`origin` は受け口のオリジン（自オリジンの判定に使う）。
 */
export function readCspViolations(body: unknown, origin: string): CspViolation[] {
  return rawReports(body).flatMap((r) => {
    const directive = directiveOf(r.effective, r.violated);
    if (directive === null) return [];
    if ([r.blocked, r.sourceFile].some((v) => typeof v === "string" && isExtension(v))) return [];
    const sourceRoute = ownRoute(r.sourceFile, origin);
    const line = lineOf(r.line);
    const source = sourceRoute === null ? "" : line === null ? sourceRoute : `${sourceRoute}:${line}`;
    return [{ directive, blocked: blockedOf(r.blocked), page: ownRoute(r.document, origin) ?? EXTERNAL, source }];
  });
}
