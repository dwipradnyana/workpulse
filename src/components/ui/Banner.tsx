import { useEffect, useRef, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "../../lib/cn";

export type BannerTone = "info" | "success" | "warning" | "danger";

const toneStyles: Record<BannerTone, { box: string; icon: typeof Info }> = {
  info: { box: "border-accent/30 bg-accent-soft", icon: Info },
  success: { box: "border-success/30 bg-success-soft", icon: CheckCircle2 },
  warning: { box: "border-warning/30 bg-warning-soft", icon: AlertTriangle },
  danger: { box: "border-danger/30 bg-danger-soft", icon: XCircle },
};

const iconColor: Record<BannerTone, string> = {
  info: "text-accent",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

export function Banner({
  tone,
  children,
  action,
  onDismiss,
  reveal,
  className,
}: {
  tone: BannerTone;
  children: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
  /** Scroll it into view when it appears: for results shown below the button that was clicked. */
  reveal?: boolean;
  className?: string;
}) {
  const { box, icon: Icon } = toneStyles[tone];
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reveal) element.current?.scrollIntoView({ block: "nearest" });
  }, [reveal, children]);

  return (
    <div
      ref={element}
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex scroll-my-6 items-start gap-3 rounded-card border px-4 py-3 text-sm text-fg-secondary", box, className)}
    >
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", iconColor[tone])} />
      <div className="min-w-0 flex-1">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="-mr-1 shrink-0 rounded p-0.5 text-fg-muted transition-colors hover:bg-hover hover:text-fg"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
