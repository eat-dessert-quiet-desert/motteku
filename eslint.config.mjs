// eslint の設定。型情報つき（typescript-eslint の projectService）で、tsconfig の対象をそのまま見る。
// 使い捨ての作業ディレクトリは .gitignore と同じものを globalIgnores に書く（eslint は .gitignore を読まない。
// 漏れは tests/quality-gate-ignores.test.ts が落とす）。
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";
import { MAX_LINES_LEDGER } from "./lib/eslint/max-lines-ledger.ts";
import { MAX_LINES, maxLinesRule } from "./lib/eslint/max-lines.ts";
import { ALLOWED_VALUES, ANY_JSON, BROWSER_LOCALE, LOCAL_TIME, SCRIPT_ARGS } from "./lib/eslint/restricted-syntax.ts";

const TS = "**/*.{ts,tsx,mts}";
const TESTS = ["**/*.test.ts", "**/*.test.tsx"];
/** アプリの中身（道具の層の lib/testing・lib/eslint とテストは除く）。 */
const APP = ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"];
const APP_TOOLS = ["lib/testing/**", "lib/eslint/**", ...TESTS];

/**
 * `no-restricted-syntax` は後に書いた設定が前を上書きする（足し合わせない）。範囲ごとに使う組を全部並べる。
 * 中身と理由は lib/eslint/restricted-syntax.ts。
 */
const restricted = (...groups) => ({ "no-restricted-syntax": ["error", ...groups.flat()] });

export default defineConfig(
  globalIgnores([
    ".claude/worktrees/**",
    "scratch/**",
    "dist/**",
    ".vinext/**",
    ".cloudflare/**",
    ".next/**",
    "next-env.d.ts",
    "screenshots/**",
    ".playwright-mcp/**",
  ]),
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  reactHooks.configs.flat["recommended-latest"],
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.node, ...globals.browser },
    },
  },
  {
    files: [TS],
    plugins: { motteku: { rules: { "max-lines": maxLinesRule } } },
    rules: {
      ...restricted(ALLOWED_VALUES, BROWSER_LOCALE),
      // `!` は「無い」ときの扱いを決めずに先送りするだけ。無ければ理由つきで throw する取り出しを書く（tsconfig の noUncheckedIndexedAccess と対）。
      "@typescript-eslint/no-non-null-assertion": "error",
      // 新しく足した union の値を switch が取りこぼしたら落とす。default は「残り全部」と書いた意図として網羅扱い。
      "@typescript-eslint/switch-exhaustiveness-check": ["error", { considerDefaultExhaustiveForUnions: true }],
    },
  },
  {
    // 1ファイルの行数の上限（lib/eslint/max-lines.ts）。テストは見本の入力を並べるので長いのが自然で、外す。
    files: [
      "app/**/*.{ts,tsx}",
      "components/**/*.{ts,tsx}",
      "lib/**/*.{ts,tsx}",
      "scripts/**/*.ts",
      ".claude/hooks/**/*.ts",
    ],
    ignores: TESTS,
    rules: { "motteku/max-lines": ["error", { max: MAX_LINES, root: import.meta.dirname, ledger: MAX_LINES_LEDGER }] },
  },
  { files: APP, ignores: APP_TOOLS, rules: restricted(ALLOWED_VALUES, LOCAL_TIME, ANY_JSON, BROWSER_LOCALE) },
  // 道具そのものの中だけは、禁じた形で書く。
  { files: ["lib/time.ts"], rules: restricted(ALLOWED_VALUES, ANY_JSON, BROWSER_LOCALE) },
  { files: ["lib/json.ts"], rules: restricted(ALLOWED_VALUES, LOCAL_TIME, BROWSER_LOCALE) },
  { files: ["lib/collections.ts"], rules: restricted(LOCAL_TIME, ANY_JSON, BROWSER_LOCALE) },
  {
    files: ["scripts/**/*.ts"],
    ignores: ["scripts/lib/args.ts", ...TESTS],
    rules: restricted(ALLOWED_VALUES, SCRIPT_ARGS, BROWSER_LOCALE),
  },
  {
    // tsconfig の対象外（設定ファイルの .mjs）は型情報なしで見る。
    files: ["**/*.{js,mjs,cjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
