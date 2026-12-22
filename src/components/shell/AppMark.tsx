import { cn } from "../../lib/cn";

/** WorkPulse logo: the pulse line from assets/icon.svg, in the same colours in every theme. */
export function AppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" aria-hidden className={cn("shrink-0", className)}>
      <rect width="1024" height="1024" rx="232" className="fill-brand" />
      <path
        d="M176 540 H372 L440 372 L548 700 L628 452 L676 540 H848"
        fill="none"
        className="stroke-brand-fg"
        strokeWidth="76"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
