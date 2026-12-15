"use client";
import { useRef } from "react";
import { Input } from "./input";
import { groupDecimal } from "@pom/document-core";
export { groupDecimal };
export function MoneyInput({
  value,
  onChange,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <Input
      {...props}
      ref={ref}
      inputMode="decimal"
      value={groupDecimal(value)}
      onChange={(event) => {
        const text = event.target.value;
        const index = text
          .slice(0, event.target.selectionStart ?? text.length)
          .replaceAll(",", "").length;
        const raw = text.replaceAll(",", "");
        onChange(raw);
        requestAnimationFrame(() => {
          const input = ref.current;
          if (!input) return;
          let seen = 0,
            caret = 0;
          while (caret < input.value.length && seen < index) {
            if (input.value[caret] !== ",") seen++;
            caret++;
          }
          input.setSelectionRange(caret, caret);
        });
      }}
      onBlur={() => {
        if (/^\d+(\.\d{0,2})?$/.test(value)) {
          const [whole, fraction = ""] = value.split(".");
          onChange(`${whole}.${fraction.padEnd(2, "0")}`);
        }
      }}
    />
  );
}
