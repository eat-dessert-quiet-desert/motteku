import { expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import "../app/globals.css";
import { render } from "../lib/testing/render.tsx";
import { TextField } from "./TextField.tsx";

function luminance(rgb: string) {
  const channels = rgb.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  if (!channels) throw new Error(`不透明な RGB 色が必要: ${rgb}`);
  return channels.slice(1).reduce((sum, channel, i) => {
    const s = Number(channel) / 255;
    const linear = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    return sum + linear * ([0.2126, 0.7152, 0.0722][i] ?? 0);
  }, 0);
}

function contrast(a: string, b: string) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

it("入力例・操作枠・キーボードの輪郭を、それぞれの背景で見分けられる", async () => {
  const c = await render(<TextField id="sheet-title" label="表題" placeholder="例：持ち寄り会" />);
  const field = c.querySelector("input");
  if (!field) throw new Error("入力欄が無い");
  await userEvent.tab();
  expect(document.activeElement).toBe(field);
  const style = getComputedStyle(field);
  const placeholder = getComputedStyle(field, "::placeholder");
  expect(placeholder.opacity).toBe("1");
  expect(contrast(placeholder.color, style.backgroundColor)).toBeGreaterThanOrEqual(4.5);
  expect(placeholder.color).not.toBe(style.color);
  expect(contrast(style.borderColor, getComputedStyle(document.body).backgroundColor)).toBeGreaterThanOrEqual(3);
  expect(style.outlineStyle).toBe("solid");
  expect(contrast(style.outlineColor, style.backgroundColor)).toBeGreaterThanOrEqual(3);
});
