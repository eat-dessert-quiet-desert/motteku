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
