/**
 * `no-restricted-syntax` で落とす書き方。eslint.config.mjs が範囲ごとに読み、restricted-syntax.test.ts が
 * 見本で「全形を拾い、許す形は通す」ことを確かめる。1ファイルで決まる判定なので、走査テストではなく lint に置く。
 */

export interface RestrictedSyntax {
  readonly selector: string;
  readonly message: string;
}

const each = (message: string, selectors: readonly string[]): RestrictedSyntax[] =>
  selectors.map((selector) => ({ selector, message }));

/**
 * 区分値の判定を `as` で黙らせる形（NP14）。`includes` の結果は型ガードにならないので、
 * 通った値に `as T` を書くことになり、許可値を足し引きしても型で落ちない。
 */
export const ALLOWED_VALUES = each(
  "区分値の判定は isAllowed(VALUES, v)（lib/collections.ts）で行う。型ガードなので as が要らない",
  [
    // (VALUES as readonly string[]).includes(v)
    "CallExpression[callee.property.name='includes'][callee.object.type='TSAsExpression']",
    // VALUES.includes(raw) ? (raw as T) : null
    "ConditionalExpression[test.callee.property.name='includes'] > TSAsExpression.consequent",
    // if (VALUES.includes(s)) return s as T;
    "IfStatement[test.callee.property.name='includes'] > ReturnStatement.consequent > TSAsExpression.argument",
    "IfStatement[test.callee.property.name='includes'] > BlockStatement.consequent > ReturnStatement > TSAsExpression.argument",
  ],
);

/**
 * スクリプトの引数の手書き（NP16）。知らないフラグを黙って捨てるので、`--dryrun` の打ち間違いで
 * 書き込みが走る。`=` を含む値を `split("=")[1]` で切り捨てる。
 */
export const SCRIPT_ARGS = each("スクリプトの引数は cliArgs() / parseCliArgs()（scripts/lib/args.ts）で読む", [
  // process.argv を .slice(…) と [1]（入口の判定）以外で触る
  "MemberExpression[object.object.name='process'][object.property.name='argv']:not([property.name='slice']):not([property.value=1])",
  ":not(MemberExpression) > MemberExpression[object.name='process'][property.name='argv']",
  // フラグの文字列で探す・比べる（argv をどこから受け取ったかに依らず拾う）
  "CallExpression[callee.property.name=/^(includes|indexOf|lastIndexOf|startsWith)$/][arguments.0.value=/^--?([a-z]|$)/]",
  "BinaryExpression[operator=/^[!=]==?$/][right.value=/^--?[a-z]/]",
  "SwitchCase[test.value=/^--?[a-z]/]",
]);

/**
 * 実行環境の TZ で動く Date の API と、日付キーの手作り（NP11）。本番の Workers は UTC、手元は JST なので、
 * 同じコードが環境で 9 時間ずれる。暦日は lib/time.ts の関数だけで切る。
 */
export const LOCAL_TIME = [
  ...each("ローカル TZ で動く Date の API は使わない。JST の暦は lib/time.ts の jstYmd() などで読む", [
    "CallExpression[callee.property.name=/^(get|set)(FullYear|Month|Date|Day|Hours|Minutes|Seconds|Milliseconds)$/]",
    "CallExpression[callee.property.name='getTimezoneOffset']",
    // new Date(2026, 6, 21) は年月日をローカル TZ で読む（new Date(ミリ秒) と new Date(ISO 文字列) は通す）
    "NewExpression[callee.name='Date'][arguments.length>1]",
  ]),
  ...each("日付キーを ISO 文字列から切らない。lib/time.ts の jstDayKey() を使う", [
    "CallExpression[callee.property.name=/^(slice|substring|substr)$/][callee.object.callee.property.name='toISOString']",
  ]),
  ...each("DayKey を名乗らせるのは lib/time.ts の中だけ。外から来た文字列は parseDayKey() / isDayKey() を通す", [
    "TSAsExpression[typeAnnotation.typeName.name='DayKey']",
  ]),
];

/**
 * 型が `any` に落ちる読み取り（json.ts の冒頭）。`JSON.parse` の戻り値と `Array.isArray` で絞った値は `any` になる。
 */
export const ANY_JSON = each(
  "JSON は parseJson() / isJsonArray() / toJsonObject()（lib/json.ts）で読む。any に落とさない",
  [
    "CallExpression[callee.object.name='JSON'][callee.property.name='parse']",
    "CallExpression[callee.object.name='Array'][callee.property.name='isArray']",
  ],
);

/**
 * 言語・時刻帯を渡さずに自動操作のブラウザを立てる形（仕様 playwright の PW6）。日付・時刻の欄の書式はブラウザの
 * UI 言語で決まり、渡し忘れると英語のブラウザで測る・撮ることになる（手元は日本語・CI だけ英語、も起きる）。
 */
export const BROWSER_LOCALE = [
  ...each("ブラウザを立てるときは LOCALE_LAUNCH（scripts/lib/browser-locale.ts）を渡す", [
    "CallExpression[callee.object.name=/^(chromium|firefox|webkit)$/][callee.property.name=/^launch/]:not(:has(Identifier[name='LOCALE_LAUNCH']))",
  ]),
  ...each("コンテキストには LOCALE_CONTEXT（scripts/lib/browser-locale.ts）を広げる", [
    "CallExpression[callee.property.name='newContext']:not(:has(Identifier[name='LOCALE_CONTEXT']))",
  ]),
];

/**
 * 画面の共通部品へ寄せる書き方（仕様 ui-parts の UI1・UI2・UI19）。部品そのもの（`UI_OWNERS`）だけが、自分の項目を外して書く。
 */
export const FORM_ACTION = each(
  "フォームは Form（components/Form.tsx）で書く。素の <form action> は失敗で入力が消え、届かない送信でエラー境界へ抜ける",
  ["JSXOpeningElement[name.name='form'] > JSXAttribute[name.name='action']"],
);

export const RAW_SUBMIT_BUTTON = each(
  "送信ボタンは SubmitButton（components/SubmitButton.tsx）。素のボタンは連打で2回送り、読み込み前にも押せてしまう",
  ["JSXOpeningElement[name.name=/^(button|input)$/] > JSXAttribute[name.name='type'][value.value='submit']"],
);

export const HAND_MADE_ACTION_ROW = each("操作ボタンの行は ActionRow（components/ActionRow.tsx）で並べる", [
  "JSXAttribute[name.name='className'][value.value=/(?=.*\\bflex\\b)(?=.*\\bjustify-end\\b)(?=.*\\bgap-)/]",
]);

export const ROLE_DIALOG = each(
  "モーダルの共通部品はまだ無い。要るときは <dialog> の showModal() で開く ModalShell を作って寄せる（仕様 ui-parts の UI11）",
  ["JSXAttribute[name.name='role'][value.value=/^(alert)?dialog$/]", "JSXOpeningElement[name.name='dialog']"],
);

export const RAW_HEADING = each(
  "見出しは Heading（components/Heading.tsx）で書く。アイコンが必須で、文字だけの見出しで説明を増やさない",
  ["JSXOpeningElement[name.name=/^h[1-6]$/]"],
);

export const ICON_LIBRARY = each(
  "アイコンは components/icons.ts の意味の名前で指す（<Icon name=…>）。ライブラリを直に読むと、同じ意味に別の絵が付く",
  ["ImportDeclaration[source.value=/^lucide-react/]"],
);

/**
 * 画面の URL の手書き（仕様 new-project の NP17 の読み替え）。vinext では Link の href に型が付かず、
 * ページを改名してもリンク切れが型で落ちない。組み立てを lib/href.ts の関数に限り、直す場所を1つにする。
 */
export const RAW_HREF = each(
  "画面の URL は lib/href.ts の関数で作る（vinext では href に型が付かず、リンク切れを型で落とせない）",
  [
    "JSXAttribute[name.name='href'] > Literal[value=/^\\//]",
    "JSXAttribute[name.name='href'] > JSXExpressionContainer > Literal[value=/^\\//]",
    "JSXAttribute[name.name='href'] > JSXExpressionContainer > TemplateLiteral",
    "CallExpression[callee.name=/^(redirect|permanentRedirect)$/] > Literal",
    "CallExpression[callee.name=/^(redirect|permanentRedirect)$/] > TemplateLiteral",
    "CallExpression[callee.property.name=/^(push|replace|prefetch)$/] > Literal[value=/^\\//]",
  ],
);

/** 画面のファイル（app/・components/）に掛ける組。 */
export const UI_PARTS = [
  FORM_ACTION,
  RAW_SUBMIT_BUTTON,
  HAND_MADE_ACTION_ROW,
  ROLE_DIALOG,
  RAW_HEADING,
  ICON_LIBRARY,
  RAW_HREF,
];

/** 部品そのものと、外す項目。名指しが当たっていることは restricted-syntax.test.ts が確かめる。 */
export const UI_OWNERS: ReadonlyMap<string, readonly RestrictedSyntax[]> = new Map([
  ["components/Form.tsx", FORM_ACTION],
  ["components/SubmitButton.tsx", RAW_SUBMIT_BUTTON],
  ["components/ActionRow.tsx", HAND_MADE_ACTION_ROW],
  ["components/Heading.tsx", RAW_HEADING],
  ["components/icons.ts", ICON_LIBRARY],
  ["lib/href.ts", RAW_HREF],
]);

/**
 * `confirm()` / `alert()`（仕様 ui-parts の UI3）。裸の呼び出しは `no-restricted-globals`、`window.confirm()` は
 * `no-restricted-properties` でしか拾えないので両方に置く。確認が要る操作が出たら ConfirmDialog を作って寄せる。
 */
const DIALOG_MESSAGE =
  "ブラウザの確認・警告の窓は使わない。確認が要るなら ConfirmDialog を作って寄せる（仕様 ui-parts の UI10）";
export const DIALOG_GLOBALS = ["confirm", "alert"].map((name) => ({ name, message: DIALOG_MESSAGE }));
export const DIALOG_PROPERTIES = ["window", "globalThis", "self"].flatMap((object) =>
  ["confirm", "alert"].map((property) => ({ object, property, message: DIALOG_MESSAGE })),
);

/**
 * 生の SQL 式の型（仕様 db の DB19）。`sql<T>` の型引数は宣言だけで値を変換しない。D1 は時刻を整数で返すので、
 * `sql<Date>` のまま読むと型は Date・中身は数になる。件数は drizzle の `count()` に寄せる（生の count( は数え方と型がずれる）。
 */
export const RAW_SQL_TYPES = [
  ...each("sql<Date> には .mapWith() を付けて値を変換する（型引数は宣言だけ）", [
    "TaggedTemplateExpression[tag.name='sql'][typeArguments.params.0.typeName.name='Date']:not(MemberExpression[property.name='mapWith'] > *)",
  ]),
  ...each("件数は drizzle-orm の count() で数える", [
    "TaggedTemplateExpression[tag.name='sql'] TemplateElement[value.raw=/\\bcount\\s*\\(/i]",
  ]),
];

/** 画面（app/・components/）から DB 層を読む import（仕様 db の DB5）。名前の付いた関数（lib/<ドメイン>/）を呼ぶ。 */
export const SCREEN_DB_IMPORTS = {
  patterns: [
    {
      regex: "(^|/)lib/db(/|$)",
      message: "画面から DB 層を読まない。lib/<ドメイン>/ の名前の付いた関数（例: lib/sheets/organizer-page.ts）を呼ぶ",
    },
  ],
};
