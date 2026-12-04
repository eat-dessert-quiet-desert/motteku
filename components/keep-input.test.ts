import { describe, expect, it } from "vitest";
import { type FieldLike, isKeptField, restoreFields, shouldRestore, snapshotFields } from "./keep-input.ts";

const text = (value: string, defaultValue = ""): FieldLike => ({ tagName: "INPUT", type: "text", value, defaultValue });

describe("keep-input", () => {
  it("hidden・file・ボタンは控えない。textarea と select は控える", () => {
    for (const type of ["hidden", "file", "submit", "button"]) expect(isKeptField({ ...text(""), type })).toBe(false);
    expect(isKeptField({ tagName: "TEXTAREA", value: "" })).toBe(true);
    expect(isKeptField({ tagName: "SELECT", value: "", options: [] })).toBe(true);
    expect(isKeptField(text(""))).toBe(true);
  });

  it("リセットで既定値へ戻された欄に、書いた内容を書き戻す", () => {
    const el = text("からあげ");
    const kept = snapshotFields([el]);
    el.value = ""; // React の reset()
    expect(restoreFields(kept)).toBe(1);
    expect(el.value).toBe("からあげ");
  });

  it("既定値が変わった欄（サーバーが新しい値を返した）は戻さない", () => {
    const el = text("からあげ");
    const [kept] = snapshotFields([el]);
    el.defaultValue = "保存後";
    el.value = "保存後";
    expect(kept && shouldRestore(kept)).toBe(false);
  });

  it("リセットの後に打ち直した欄は戻さない", () => {
    const el = text("からあげ");
    const [kept] = snapshotFields([el]);
    el.value = "おにぎり";
    expect(kept && shouldRestore(kept)).toBe(false);
  });

  it("画面から外れた欄・何も書いていなかった欄は戻さない", () => {
    const gone = text("からあげ");
    const empty = text("");
    const kept = snapshotFields([gone, empty]);
    gone.value = "";
    gone.isConnected = false;
    expect(restoreFields(kept)).toBe(0);
  });

  it("チェックボックスは入り切りで比べる（value 属性の有無に左右されない）", () => {
    const el: FieldLike = { tagName: "INPUT", type: "checkbox", value: "on", checked: true, defaultChecked: false };
    const kept = snapshotFields([el]);
    el.checked = false;
    expect(restoreFields(kept)).toBe(1);
    expect(el.checked).toBe(true);
  });
});
