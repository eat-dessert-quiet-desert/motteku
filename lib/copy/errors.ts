/**
 * 書き込みが通らなかったときの文言（仕様 ui-parts の UI9）。アクションごと・部品のプロップで書き分けず、ここから引く。
 * トーストで出す短い1文にする。
 */

/** 送信が届かなかった（通信断・サーバー落ち）。入力は残っているので、そのまま送り直せる。 */
export const SUBMIT_FAILED = "送信できませんでした";

/** 開いている画面が古く、サーバーの処理と合わない（デプロイの後など）。 */
export const RELOAD_REQUIRED = "再読み込みしてから送ってください";

/** 入力が足りない・形が合わない（ブラウザの検査を外した送信など）。 */
export const INVALID_INPUT = "入力を確かめてください";

/** 引き受けようとした数が、ほかの参加者に先に埋められていた（または幹事が品目を直した）。画面は出し直してある。 */
export const CLAIM_REJECTED = "数を確認する品目があります";

/** 同じ表に同じ表示名の参加者がいる。 */
export const NAME_TAKEN = "その表示名は使われています";

export const MISSING_TITLES = { sheet: "表のリンクが見つかりません", page: "ページが見つかりません" } as const;

export const CREATE_CHANGED = "作成内容が変わっています。新しい表は作成画面を開き直してください";

export const WRITE_LIMITED = "送信が続いています。1分ほど待ってから送ってください";
export const AT_CAPACITY = "登録できる件数が上限に達しました";
export const HUMAN_CHECK_FAILED = "認証を確認してから、もう一度作成してください";
