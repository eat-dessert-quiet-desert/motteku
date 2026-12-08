import { beforeAll } from "vitest";
import { startTestDb, type TestDb } from "./d1.ts";

/** テストファイルで共有する D1 を最初のテスト前に起こし、最後に片づける。 */
export function setupTestDb(): Pick<TestDb, "db" | "d1"> {
  let testDb: TestDb;
  beforeAll(async () => {
    testDb = await startTestDb();
    return () => testDb.dispose();
  });

  return {
    get db() {
      return testDb.db;
    },
    get d1() {
      return testDb.d1;
    },
  };
}
