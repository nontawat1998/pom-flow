"use client";
import { useState } from "react";
import { Button } from "./button";
import { Popover, PopoverTrigger, PopoverContent } from "./popover";
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "./command";
import { Check, ChevronDown } from "./material-icons";
export function EntityPicker({
  value,
  label,
  selectedLabel,
  options,
  query,
  onSearch,
  onChange,
  empty,
  pending,
  searchLabel,
}: {
  value: string;
  label: string;
  selectedLabel?: string;
  options: { value: string; label: string }[];
  query: string;
  onSearch: (value: string) => void;
  onChange: (value: string) => void;
  empty: string;
  pending?: boolean;
  searchLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((option) => option.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          className="entity-picker w-full justify-between font-normal"
        >
          <span className="min-w-0 truncate">
            {value ? (chosen?.label ?? selectedLabel ?? label) : label}
          </span>
          <ChevronDown size={18} />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[var(--radix-popover-trigger-width)] p-0"
        align="start"
      >
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={searchLabel}
            aria-label={searchLabel}
            value={query}
            onValueChange={onSearch}
          />
          <CommandList>
            <CommandEmpty>{empty}</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value || "manual"}
                  value={option.value || "manual"}
                  onSelect={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                >
                  <span className="min-w-0 flex-1 whitespace-normal">
                    {option.label}
                  </span>
                  {value === option.value && <Check size={18} />}
                </CommandItem>
              ))}
            </CommandGroup>
            {pending && (
              <div
                role="status"
                className="px-3 py-2 text-sm text-muted-foreground"
              >
                …
              </div>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
