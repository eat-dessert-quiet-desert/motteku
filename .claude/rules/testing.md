---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "lib/testing/**"
  - "vitest.config.ts"
  - "scripts/gate.sh"
  - "scripts/lib/**"
  - ".husky/**"
---

# テストと品質ゲート

- 層は拡張子だけで決める（`*.test.ts`＝node・`*.shell.test.ts`＝シェル・`*.db.test.ts`＝実 DB・`*.test.tsx`＝実ブラウザ）。置き場で分けない。部品は `lib/testing/render.tsx` で描く。
- ファイルを集めるなら `lib/testing/sources.ts`（`sourceFiles`・`sourceTexts`・`trackedTextFiles`）、コメントを除くなら `stripComments`。自前で `readdirSync` しない。
- 子プロセスは `childEnv()` で env を作り、同期なら `timeout: CHILD_TIMEOUT_MS` を付ける。
- 走査テストには「空振りしていない」it（件数の下限と、陽性・陰性の見本を検査関数そのものに当てる）を置く。見本を持つテスト自身だけを `SELF` で外す。
- 報告は `相対パス:行（理由）` の配列を `[]` と比べ、直し方を失敗の文に書く。許可リストは理由を値に持たせる。
- ゲートの工程を足すときは `scripts/gate.sh` と `tests/gate.test.ts` の `STEPS` を一緒に直す。CI のジョブは増やさない。
- 理由と層の表は `docs/testing.md`。
