import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface CardProps extends HTMLAttributes<HTMLElement> {
  padding?: "md" | "none";
}

export function Card({ padding = "md", className, ...rest }: CardProps) {
  return (
    <section
      className={cn("rounded-card border border-border bg-surface", padding === "md" && "p-5", className)}
      {...rest}
    />
  );
}

export function CardHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] leading-[22px] font-semibold text-fg">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] leading-[18px] text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
