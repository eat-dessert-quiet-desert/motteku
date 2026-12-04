import { describe, expect, it } from "vitest";
import { CliArgsError, parseCliArgs } from "./args.ts";

const spec = {
  options: { "dry-run": { type: "boolean" }, out: { type: "string" } },
} as const;

describe("parseCliArgs", () => {
  it("--out=x と --out x のどちらでも読み、= を含む値を切らない", () => {
    expect(parseCliArgs(["--out=a=b?c=d", "--dry-run"], spec).values).toEqual({ out: "a=b?c=d", "dry-run": true });
    expect(parseCliArgs(["--out", "x"], spec).values).toEqual({ out: "x" });
    expect(parseCliArgs([], spec).values).toEqual({});
  });

  it("打ち間違えたフラグは、使えるオプションを添えて落とす", () => {
    for (const argv of [["--dryrun"], ["--dry_run"], ["-d"]]) {
      expect(() => parseCliArgs(argv, spec), argv.join(" ")).toThrow(CliArgsError);
    }
    expect(() => parseCliArgs(["--dryrun"], spec)).toThrow("--dry-run / --out <値>");
  });

  it("値の抜け・真偽値への値は落とす", () => {
    expect(() => parseCliArgs(["--out"], spec)).toThrow(CliArgsError);
    expect(() => parseCliArgs(["--dry-run=yes"], spec)).toThrow(CliArgsError);
  });

  it("位置引数は許したときだけ受ける", () => {
    expect(() => parseCliArgs(["extra"], spec)).toThrow("オプション以外の引数は受け付けません: extra");
    expect(parseCliArgs(["a", "b"], { ...spec, allowPositionals: true }).positionals).toEqual(["a", "b"]);
  });

  it("値の型が付く", () => {
    const { values } = parseCliArgs(["--out", "x"], spec);
    const out: string | undefined = values.out;
    const dryRun: boolean | undefined = values["dry-run"];
    expect([out, dryRun]).toEqual(["x", undefined]);
  });
});
