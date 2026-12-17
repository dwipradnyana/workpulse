import type { ReactElement } from "react";
import * as RadixMenu from "@radix-ui/react-dropdown-menu";
import { Check, type LucideIcon } from "lucide-react";

export type DropdownItem =
  | { type?: "item"; label: string; icon?: LucideIcon; checked?: boolean; onSelect: () => void }
  | { type: "separator" };

export function DropdownMenu({
  trigger,
  items,
  align = "start",
  side = "bottom",
}: {
  trigger: ReactElement;
  items: DropdownItem[];
  align?: "start" | "end";
  side?: "top" | "bottom" | "right";
}) {
  return (
    <RadixMenu.Root>
      <RadixMenu.Trigger asChild>{trigger}</RadixMenu.Trigger>
      <RadixMenu.Portal>
        <RadixMenu.Content
          align={align}
          side={side}
          sideOffset={6}
          className="wp-pop-in z-50 min-w-[180px] rounded-card border border-border bg-surface p-1 text-sm text-fg shadow-overlay"
        >
          {items.map((item, i) =>
            item.type === "separator" ? (
              <RadixMenu.Separator key={`sep-${i}`} className="my-1 h-px bg-border" />
            ) : (
              <RadixMenu.Item
                key={item.label}
                onSelect={item.onSelect}
                className="flex h-8 cursor-pointer items-center gap-2 rounded-[6px] px-2 outline-none select-none data-[highlighted]:bg-hover"
              >
                {item.icon && <item.icon className="h-4 w-4 text-fg-muted" />}
                <span className="flex-1">{item.label}</span>
                {item.checked && <Check className="h-4 w-4 text-accent" />}
              </RadixMenu.Item>
            ),
          )}
        </RadixMenu.Content>
      </RadixMenu.Portal>
    </RadixMenu.Root>
  );
}
