"use client";
import { useState } from "react";
import { SHEET_FIELDS } from "../../lib/sheets/input.ts";

/** エラー応答でページが再描画されても、開いたフォームの鍵を再送に使う。 */
export function CreateIntent({ initial }: { initial: string }) {
  const [intent] = useState(initial);
  return <input type="hidden" name={SHEET_FIELDS.intent} value={intent} />;
}
