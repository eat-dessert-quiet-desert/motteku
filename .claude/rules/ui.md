---
paths:
  - "app/**"
  - "components/**"
---

# 画面

手書きせず `components/` 直下の部品を通す。素の書き方は lint（`lib/eslint/restricted-syntax.ts` の `UI_PARTS`）が落とし、理由は落ちた文と部品の冒頭にある。

| 用途                               | 部品                                         |
| ---------------------------------- | -------------------------------------------- |
| フォーム・送信ボタン               | `Form`・`SubmitButton`                       |
| ボタンの行・入力欄とボタンのクラス | `ActionRow`・`fieldClass()`・`buttonClass()` |
| 見出し（アイコン必須）             | `Heading`                                    |
| 数の増減（− / ＋）                 | `Stepper`                                    |
| アイコン                           | `Icon`（意味の名前は `components/icons.ts`） |
| 残してよい説明                     | `Note`（`why` は4種）                        |
| 画面の URL                         | `lib/href.ts`                                |

- Server Action は `ActionState`（`lib/access/action-state.ts`）を返す。知らせるのは `Form` のトーストだけ。
- 文言は体言で。文の形（「。」・です／ます）は `tests/ui-copy.test.ts` が落とす。
- 部品をマウントして確かめるテストは `*.test.tsx`（実ブラウザ）。
