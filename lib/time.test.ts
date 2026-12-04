import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  isDayKey,
  jstDayEndUtc,
  jstDayKey,
  jstDayStartUtc,
  jstEpochDay,
  jstMidnightUtc,
  jstTimeKey,
  jstWeekdayLabel,
  jstYmd,
  parseDayKey,
  parseJstWallClock,
  shiftDayKey,
  toDate,
} from "./time.ts";

const at = (iso: string) => new Date(iso);

describe("テストの前提", () => {
  it("本番の Workers と同じ UTC で回っている", () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(0);
  });
});

describe("JST の暦日の境界", () => {
  it("UTC 14:59 は JST の同じ日、15:00 は翌日", () => {
    expect(jstDayKey(at("2026-07-31T14:59:59.999Z"))).toBe("2026-07-31");
    expect(jstDayKey(at("2026-07-31T15:00:00.000Z"))).toBe("2026-08-01");
  });

  it("年をまたぐ境界も JST で切る", () => {
    expect(jstDayKey(at("2026-12-31T14:59:59.999Z"))).toBe("2026-12-31");
    expect(jstDayKey(at("2026-12-31T15:00:00.000Z"))).toBe("2027-01-01");
    expect(jstYmd(at("2026-12-31T15:00:00.000Z"))).toEqual({ y: 2027, m: 1, d: 1 });
  });

  it("その日の 0:00 と 23:59:59.999（JST）の瞬間", () => {
    const noon = at("2026-08-01T03:00:00Z"); // 12:00 JST
    expect(jstDayStartUtc(noon).toISOString()).toBe("2026-07-31T15:00:00.000Z");
    expect(jstDayEndUtc(noon).toISOString()).toBe("2026-08-01T14:59:59.999Z");
    expect(jstDayStartUtc(at("2026-07-31T15:00:00Z")).toISOString()).toBe("2026-07-31T15:00:00.000Z");
  });

  it("通し番号の差が暦日の差になる", () => {
    expect(jstEpochDay(at("2026-08-01T14:59:59Z")) - jstEpochDay(at("2026-07-31T15:00:00Z"))).toBe(0);
    expect(jstEpochDay(at("2026-07-31T15:00:00Z")) - jstEpochDay(at("2026-07-31T14:59:59Z"))).toBe(1);
  });

  it("曜日と時刻も JST の暦で読む", () => {
    // 2026-08-01 は土曜。UTC ではまだ金曜の 15:00
    expect(jstWeekdayLabel(at("2026-07-31T15:00:00Z"))).toBe("土");
    expect(jstWeekdayLabel(at("2026-07-31T14:59:59Z"))).toBe("金");
    expect(jstTimeKey(at("2026-07-31T15:30:00Z"))).toBe("00:30");
  });

  it("範囲外の月と日は暦どおり繰り上がる", () => {
    expect(jstDayKey(jstMidnightUtc(2026, 13, 1))).toBe("2027-01-01");
    expect(jstDayKey(jstMidnightUtc(2026, 3, 0))).toBe("2026-02-28");
  });
});

describe("日付キーの解釈", () => {
  it("形だけを見る isDayKey", () => {
    expect(isDayKey("2026-08-01")).toBe(true);
    expect(isDayKey("2026/08/01")).toBe(false);
    expect(isDayKey("2026-8-1")).toBe(false);
    expect(isDayKey(null)).toBe(false);
  });

  it("parseDayKey は JST の 0:00 を返し、暦に無い日を弾く", () => {
    expect(parseDayKey("2026-08-01")?.toISOString()).toBe("2026-07-31T15:00:00.000Z");
    expect(parseDayKey("2028-02-29")).not.toBeNull();
    expect(parseDayKey("2026-02-29")).toBeNull();
    expect(parseDayKey("2026-02-31")).toBeNull();
    expect(parseDayKey("2026-13-01")).toBeNull();
    expect(parseDayKey("")).toBeNull();
  });

  it("shiftDayKey は月末・年末をまたぐ", () => {
    expect(shiftDayKey("2026-07-31", 1)).toBe("2026-08-01");
    expect(shiftDayKey("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftDayKey("2026-02-31", 1)).toBeNull();
  });
});

describe("壁時計の日時", () => {
  it("オフセットの無い値は JST として読む（UTC の環境でも 9 時間ずれない）", () => {
    expect(parseJstWallClock("2026-07-21T10:00")?.toISOString()).toBe("2026-07-21T01:00:00.000Z");
    expect(parseJstWallClock("2026-07-21 10:00:30")?.toISOString()).toBe("2026-07-21T01:00:30.000Z");
    expect(parseJstWallClock("2026-07-21")?.toISOString()).toBe("2026-07-20T15:00:00.000Z");
  });

  it("オフセット付きはそのまま読む", () => {
    expect(parseJstWallClock("2026-07-21T10:00:00Z")?.toISOString()).toBe("2026-07-21T10:00:00.000Z");
    expect(parseJstWallClock("2026-07-21T10:00:00+09:00")?.toISOString()).toBe("2026-07-21T01:00:00.000Z");
  });

  it("空・暦に無い日・範囲外の時刻・ローカル TZ で読まれる形は null", () => {
    for (const raw of ["", "  ", null, undefined, "2026-02-31T10:00", "2026-07-21T24:00", "2026/07/21 10:00", "x"]) {
      expect(parseJstWallClock(raw), String(raw)).toBeNull();
    }
  });
});

describe("toDate", () => {
  it("Date と文字列を受け、不正な値は null", () => {
    const d = at("2026-08-01T00:00:00Z");
    expect(toDate(d)).toBe(d);
    expect(toDate("2026-08-01T00:00:00Z")?.getTime()).toBe(d.getTime());
    expect(toDate("not a date")).toBeNull();
    expect(toDate(null)).toBeNull();
    expect(toDate("")).toBeNull();
  });

  it("DAY_MS は 1 日のミリ秒", () => {
    expect(DAY_MS).toBe(86_400_000);
  });
});
