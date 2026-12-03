// eslint の設定。型情報つき（typescript-eslint の projectService）で、tsconfig の対象をそのまま見る。
// 使い捨ての作業ディレクトリは .gitignore と同じものを globalIgnores に書く（eslint は .gitignore を読まない。
// 漏れは tests/quality-gate-ignores.test.ts が落とす）。
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    ".claude/worktrees/**",
    "scratch/**",
    "dist/**",
    ".vinext/**",
    ".cloudflare/**",
    ".next/**",
    "next-env.d.ts",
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
    // tsconfig の対象外（設定ファイルの .mjs）は型情報なしで見る。
    files: ["**/*.{js,mjs,cjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
