import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/cn";
import { focusRing, Tooltip } from "../ui";

export function SidebarItem({
  icon: Icon,
  label,
  active = false,
  collapsed,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  collapsed: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip content={label} side="right" disabled={!collapsed}>
      <button
        type="button"
        onClick={onClick}
        aria-label={collapsed ? label : undefined}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex h-9 w-full items-center gap-3 rounded-control px-2.5 text-left text-sm transition-colors duration-150",
          focusRing,
          active ? "bg-hover font-medium text-fg" : "text-fg-muted hover:bg-hover hover:text-fg",
          collapsed && "justify-center px-0",
        )}
      >
        <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-accent" : "text-fg-subtle")} />
        {!collapsed && <span className="truncate">{label}</span>}
      </button>
    </Tooltip>
  );
}
