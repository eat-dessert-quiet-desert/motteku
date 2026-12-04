/**
 * 実ブラウザの層が、参加者と同じ言語・時刻帯・画面の幅で立っていること（vitest.config.ts・scripts/lib/browser-locale.ts）。
 * CI の Linux でも同じ値になることを、この層が CI で走ることで確かめる。
 */
import { describe, expect, it } from "vitest";

describe("実ブラウザの層の環境", () => {
  it("言語は ja-JP、時刻帯は Asia/Tokyo", () => {
    expect(navigator.language).toBe("ja-JP");
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("Asia/Tokyo");
    expect(new Date(0).toLocaleString()).toBe("1970/1/1 9:00:00");
  });

  it("画面はスマホの幅（390×844）", () => {
    expect([window.innerWidth, window.innerHeight]).toEqual([390, 844]);
  });
});
