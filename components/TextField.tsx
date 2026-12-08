import type { ComponentProps } from "react";
import { fieldClass } from "./field.ts";

type Props = Omit<ComponentProps<"input">, "id" | "type" | "className" | "pattern"> & {
  id: string;
  label: string;
};

/** ラベルを入力後も残し、押すと対応するテキスト欄に移す。 */
export function TextField({ id, label, required, ...input }: Props) {
  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <input
        {...input}
        id={id}
        required={required}
        pattern={required ? ".*\\S.*" : undefined}
        className={fieldClass()}
      />
    </div>
  );
}
