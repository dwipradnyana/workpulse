import type { ReactNode } from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "../../lib/cn";

const sizes = { sm: "max-w-[420px]", md: "max-w-[540px]", lg: "max-w-[680px]" } as const;

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  dismissible = true,
  closeOnOutsideClick = dismissible,
  closeOnEscape = dismissible,
  size = "md",
  children,
  footer,
}: {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Shows the close button and allows closing at all. */
  dismissible?: boolean;
  /** Close when clicking the backdrop. Defaults to `dismissible`. */
  closeOnOutsideClick?: boolean;
  /** Close on Escape. Defaults to `dismissible`. */
  closeOnEscape?: boolean;
  size?: keyof typeof sizes;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const blockOutside = (e: Event) => {
    if (!closeOnOutsideClick) e.preventDefault();
  };
  const blockEscape = (e: KeyboardEvent) => {
    if (!closeOnEscape) e.preventDefault();
  };

  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => (dismissible || next) && onOpenChange?.(next)}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="wp-fade-in fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" />
        <RadixDialog.Content
          onEscapeKeyDown={blockEscape}
          onPointerDownOutside={blockOutside}
          onInteractOutside={blockOutside}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "wp-pop-in fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-48px)] w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-modal border border-border bg-surface text-fg shadow-overlay outline-none",
            sizes[size],
          )}
        >
          <div className="flex items-start justify-between gap-4 px-6 pt-5">
            <div className="min-w-0">
              <RadixDialog.Title className="font-serif text-[21px] leading-7 font-medium text-fg">{title}</RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="mt-1 text-[13px] leading-[18px] text-fg-muted">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            {dismissible && (
              <RadixDialog.Close
                aria-label="Close"
                className="-mr-2 shrink-0 rounded-control p-1.5 text-fg-muted transition-colors hover:bg-hover hover:text-fg"
              >
                <X className="h-4 w-4" />
              </RadixDialog.Close>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
          {footer && <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-3.5">{footer}</div>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
