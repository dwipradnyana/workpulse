import type { ReactNode } from "react";

export function TopBar({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border px-6">
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold text-fg">{title}</div>
        {subtitle && <div className="truncate text-xs leading-4 text-fg-subtle">{subtitle}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}
