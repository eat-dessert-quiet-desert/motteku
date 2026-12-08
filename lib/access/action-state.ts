/**
 * フォームから呼ぶ Server Action の結果の型（仕様 ui-parts の UI5）。`Promise<void>` にせず必ずこれを返す。
 * 知らせるのはトーストだけ（components/Form.tsx）。成功のあとに画面を移るなら `redirect()` を投げ、結果は返らない。
 */
export type ActionState = { readonly ok: true; readonly message: string } | FailureState;

export interface FailureState {
  readonly ok: false;
  readonly outcomes?: readonly { readonly itemId: string; readonly saved: boolean }[];
  readonly message: string;
}

export const success = (message: string): ActionState => ({ ok: true, message });
export const failure = (message: string): FailureState => ({ ok: false, message });
