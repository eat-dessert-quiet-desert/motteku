/**
 * PreToolUse で止める判定の一覧。足したら、テスト（tests/agent/）に MUST_DENY / MUST_ALLOW を足す。
 * Codex にも同じものが効く（.codex/hooks/claude-hooks.sh が settings.json の hooks を流す）。
 */
import { closesIssueCheck } from "./closes-issue.ts";
import { designMemoCheck } from "./design-memo.ts";
import { directTscCheck } from "./direct-tsc.ts";
import { localCleanupCheck } from "./local-cleanup.ts";
import { mergeCheck } from "./merge.ts";
import { prBodyLengthCheck } from "./pr-body-length.ts";
import { prodBrowserCheck } from "./prod-browser.ts";
import { secretFilesCheck } from "./secret-files.ts";
import { sharedGitCheck } from "./shared-git.ts";
import { verifyBeforePrCheck } from "./verify-before-pr.ts";
import type { Check } from "../lib/types.ts";

export const CHECKS: readonly Check[] = [
  secretFilesCheck,
  mergeCheck,
  sharedGitCheck,
  localCleanupCheck,
  designMemoCheck,
  closesIssueCheck,
  prBodyLengthCheck,
  prodBrowserCheck,
];

/**
 * 警告の段。止めずに文を載せ、当たった回数を残す（lib/warnings.ts）。回数を見て、deny にするなら CHECKS へ移す。
 * キーは記録に残す名前。足したら tests/agent/warnings.test.ts に当たる例と素通りする例を足す。
 */
export const WARNINGS: Readonly<Record<string, Check>> = {
  "direct-tsc": directTscCheck,
  "verify-before-pr": verifyBeforePrCheck,
};
