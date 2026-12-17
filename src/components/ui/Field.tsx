import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

export function Field({
  label,
  hint,
  error,
  htmlFor,
  className,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-[13px] leading-[18px] font-medium text-fg-secondary">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-xs leading-4 text-danger">{error}</p>
      ) : hint ? (
        <p className="text-xs leading-4 text-fg-subtle">{hint}</p>
      ) : null}
    </div>
  );
}
