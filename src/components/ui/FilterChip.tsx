import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/cn";
import { focusRing } from "./Button";

/** Toggleable pill used for tag filters. */
export function FilterChip({
  active,
  className,
  type,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean }) {
  return (
    <button
      type={type ?? "button"}
      aria-pressed={active}
      className={cn(
        "inline-flex h-7 items-center rounded-full px-2.5 text-[13px] transition-colors duration-150",
        focusRing,
        active ? "bg-accent-soft font-medium text-accent-text" : "text-fg-muted hover:bg-hover hover:text-fg",
        className,
      )}
      {...rest}
    />
  );
}
