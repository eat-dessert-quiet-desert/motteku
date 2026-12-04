/**
 * スクリプトの引数を読む共通部品。`node:util` の `parseArgs` を `strict: true` で呼ぶ。
 *
 * `process.argv.includes("--dry-run")` の手書きは知らないフラグを黙って捨てるので、`--dryrun` と打ち間違えると
 * 「ドライランのつもりで書き込む」。`split("=")[1]` は `=` を含む値を切り捨て、`--org --all` では `--org` の値が
 * `--all` になる。ここを通せば、どれも何かに触る前に終了コード2で止まる。
 * `scripts/` での手書きは lint が落とす（lib/eslint/restricted-syntax.ts の SCRIPT_ARGS）。
 *
 *   const { values } = cliArgs({
 *     options: { "dry-run": { type: "boolean" }, out: { type: "string" } },
 *     usage: "node scripts/x.ts [--dry-run] [--out <パス>]",
 *   });
 */
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";

export class CliArgsError extends Error {
  override name = "CliArgsError";
}

export interface CliSpec<O extends ParseArgsOptionsConfig> {
  readonly options: O;
  /** 位置引数を受けるか。既定は受けない（余計な引数は打ち間違いとして落とす）。 */
  readonly allowPositionals?: boolean;
  /** 誤りのときに出す使い方の1行。 */
  readonly usage?: string;
}

/** 使えるオプションの一覧（`--out <値> / --dry-run`）。 */
function optionList(options: ParseArgsOptionsConfig): string {
  const names = Object.entries(options).map(([name, o]) => (o.type === "string" ? `--${name} <値>` : `--${name}`));
  return names.length > 0 ? names.join(" / ") : "なし";
}

function errorCode(e: unknown): unknown {
  return typeof e === "object" && e !== null && "code" in e ? e.code : undefined;
}

/** 引数を読む。誤りなら `CliArgsError` を投げる（引数を読む関数をテストするときはこちら）。 */
export function parseCliArgs<const O extends ParseArgsOptionsConfig>(argv: readonly string[], spec: CliSpec<O>) {
  let parsed;
  try {
    // 位置引数の可否は下で自分で見る（「知らないオプション」と「余計な位置引数」で別の文言を出すため）。
    parsed = parseArgs({ args: [...argv], options: spec.options, strict: true, allowPositionals: true });
  } catch (e) {
    const code = errorCode(e);
    const message = e instanceof Error ? e.message : String(e);
    if (code === "ERR_PARSE_ARGS_UNKNOWN_OPTION")
      throw new CliArgsError(`知らないオプションです（使えるのは ${optionList(spec.options)}）: ${message}`);
    if (code === "ERR_PARSE_ARGS_INVALID_OPTION_VALUE")
      throw new CliArgsError(`オプションの値の渡し方が違います: ${message}`);
    throw e;
  }
  if (!spec.allowPositionals && parsed.positionals.length > 0)
    throw new CliArgsError(`オプション以外の引数は受け付けません: ${parsed.positionals.join(" ")}`);
  return parsed;
}

/** スクリプト本体用。誤りなら何もせずに理由と使い方を出し、終了コード2で抜ける。 */
export function cliArgs<const O extends ParseArgsOptionsConfig>(spec: CliSpec<O>) {
  try {
    return parseCliArgs(process.argv.slice(2), spec);
  } catch (e) {
    if (!(e instanceof CliArgsError)) throw e;
    console.error(`✗ ${e.message}`);
    if (spec.usage) console.error(`使い方: ${spec.usage}`);
    process.exit(2);
  }
}
