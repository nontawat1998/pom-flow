"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectDismissContext,
  SelectContent,
  SelectGroup,
  SelectLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";
type Props = Omit<React.ComponentProps<"select">, "size" | "multiple"> & {
  size?: "sm" | "default";
};
const first = (nodes: React.ReactNode): string | undefined => {
  for (const node of React.Children.toArray(nodes)) {
    if (
      !React.isValidElement<{
        value?: string;
        children?: React.ReactNode;
        disabled?: boolean;
      }>(node)
    )
      continue;
    if (node.type === "option" && !node.props.disabled)
      return String(node.props.value ?? node.props.children ?? "");
    const nested = first(node.props.children);
    if (nested !== undefined) return nested;
  }
};
function labels(nodes: React.ReactNode): Record<string, React.ReactNode> {
  let result: Record<string, React.ReactNode> = {};
  for (const node of React.Children.toArray(nodes)) {
    if (
      !React.isValidElement<{ value?: string; children?: React.ReactNode }>(
        node,
      )
    )
      continue;
    if (node.type === "option")
      result[String(node.props.value ?? node.props.children ?? "")] =
        node.props.children;
    else result = { ...result, ...labels(node.props.children) };
  }
  return result;
}
function NativeSelect({
  children,
  className,
  value,
  defaultValue,
  onChange,
  name,
  disabled,
  required,
  id,
  size = "default",
  ...props
}: Props) {
  const [open, setOpen] = React.useState(false);
  const registerDismiss = React.useContext(SelectDismissContext);
  React.useEffect(() => {
    if (!open) return;
    registerDismiss(() => setOpen(false));
    return () => registerDismiss(null);
  }, [open, registerDismiss]);
  const native = React.useRef<HTMLSelectElement>(null);
  const [label, setLabel] = React.useState<string>();
  React.useEffect(() => {
    const parent = native.current?.closest("label");
    const text =
      parent &&
      Array.from(parent.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join(" ")
        .trim();
    setLabel(text || undefined);
  }, [children]);
  const [local, setLocal] = React.useState(
    String(defaultValue ?? first(children) ?? ""),
  );
  const selected = value === undefined ? local : String(value);
  React.useEffect(() => {
    const form = native.current?.form;
    const reset = () => setLocal(String(defaultValue ?? first(children) ?? ""));
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [defaultValue, children]);
  function items(nodes: React.ReactNode): React.ReactNode {
    return React.Children.map(nodes, (node) => {
      if (
        !React.isValidElement<{
          value?: string;
          children?: React.ReactNode;
          disabled?: boolean;
          label?: string;
        }>(node)
      )
        return null;
      if (node.type === React.Fragment) return items(node.props.children);
      if (node.type === "optgroup")
        return (
          <SelectGroup>
            <SelectLabel>{node.props.label}</SelectLabel>
            {items(node.props.children)}
          </SelectGroup>
        );
      const v = String(node.props.value ?? node.props.children ?? "");
      return v ? (
        <SelectItem value={v} disabled={node.props.disabled}>
          {node.props.children}
        </SelectItem>
      ) : null;
    });
  }
  return (
    <div data-slot="native-select-wrapper" className="w-full min-w-0">
      <select
        ref={native}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        value={selected}
        onChange={() => {}}
      >
        {children}
      </select>
      <Select
        open={open}
        onOpenChange={(next, details) => {
          if (!next && details.reason === "escape-key")
            details.event.stopImmediatePropagation();
          setOpen(next);
        }}
        modal={false}
        items={labels(children)}
        name={name}
        value={selected}
        disabled={disabled}
        required={required}
        onValueChange={(next) => {
          const v = String(next ?? "");
          setLocal(v);
          if (native.current) {
            native.current.value = v;
            onChange?.({
              target: native.current,
              currentTarget: native.current,
            } as React.ChangeEvent<HTMLSelectElement>);
          }
        }}
      >
        <SelectTrigger
          id={id}
          data-size={size}
          className={cn("w-full", className)}
          aria-label={props["aria-label"] ?? label}
          aria-labelledby={props["aria-labelledby"]}
          aria-invalid={props["aria-invalid"]}
        >
          <SelectValue
            placeholder={
              labels(children)[selected] ??
              labels(children)[first(children) ?? ""] ??
              "—"
            }
          />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} className="max-h-72">
          {items(children)}
        </SelectContent>
      </Select>
    </div>
  );
}
function NativeSelectOption(props: React.ComponentProps<"option">) {
  return <option {...props} />;
}
function NativeSelectOptGroup(props: React.ComponentProps<"optgroup">) {
  return <optgroup {...props} />;
}
export { NativeSelect, NativeSelectOption, NativeSelectOptGroup };
