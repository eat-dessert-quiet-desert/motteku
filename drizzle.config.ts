/**
 * drizzle-kit は SQL を**生成するだけ**に使う（`pnpm db:generate`）。当てるのは `cf d1 migrations apply`
 * （`d1_migrations` 表にファイル名で記録する）。drizzle の migrator・push は使わない（docs/db.md）。
 */
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./lib/db/schema.ts",
  out: "./migrations",
});
