/**
 * 配列 → Map の引き当てと、区分値の型ガード。
 *
 * 取得した行から id で引き当てる処理を `.map()` の中の `rows.find(...)` で書くと、行数 × 件数の
 * 線形探索になる。先に Map を作れば引き当ては O(1) で、結果も変わらない。
 *
 * `Map.groupBy`（ES2024）を使わずに `groupBy` を持つのは、Safari 17.4 未満に無いため。
 * このファイルはクライアントの束にも載る。対象のブラウザが上がったら置き換えてよい。
 */

/** キーごとに最初の行だけを持つ Map（`Array#find` と同じ「最初に一致した行」）。 */
export function indexFirstBy<T, K>(rows: readonly T[], keyOf: (row: T) => K): Map<K, T> {
  const map = new Map<K, T>();
  for (const row of rows) {
    const key = keyOf(row);
    if (!map.has(key)) map.set(key, row);
  }
  return map;
}

/**
 * キーごとの件数を1周で数える。`keys.map((k) => rows.filter(...).length)` はキーの数だけ全件を回す。
 * 出てこないキーは Map に入らないので、読む側は `counts.get(key) ?? 0` とする。
 */
export function countBy<T, K>(rows: readonly T[], keyOf: (row: T) => K): Map<K, number> {
  const map = new Map<K, number>();
  for (const row of rows) {
    const key = keyOf(row);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
}

/** キーごとに行を束ねた Map。各配列は元の並び順を保つ（`Array#filter` と同じ順序）。 */
export function groupBy<T, K>(rows: readonly T[], keyOf: (row: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const bucket = map.get(key);
    if (bucket) bucket.push(row);
    else map.set(key, [row]);
  }
  return map;
}

/**
 * 区分値の判定。`(VALUES as readonly string[]).includes(v)` の後に `v as T` と書く形の代わり。
 * 型ガードなので、通った値が区分値の型を持つ（許可値を足し引きしたとき、使う側が typecheck で落ちる）。
 * `unknown` も受ける（JSON・URL のクエリを確かめるため）。`as` で広げた `includes` は lint が落とす。
 */
export function isAllowed<T extends string>(values: readonly T[], v: unknown): v is T {
  return (values as readonly unknown[]).includes(v);
}
