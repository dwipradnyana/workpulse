export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
/** Recolours a secondary/ghost button's text without fighting its variant classes. */
export type ButtonTone = "danger" | "accent" | "success";

export const focusRing =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-bg";

const variantBase: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover",
  secondary: "border border-border bg-surface hover:bg-hover hover:border-border-strong",
  ghost: "hover:bg-hover",
  danger: "border border-danger/40 bg-danger-soft text-danger hover:bg-danger/15",
};

// Text colours for secondary/ghost, kept separate so a tone can replace them
// instead of adding a second, conflicting text-* class.
const neutralText: Partial<Record<ButtonVariant, string>> = {
  secondary: "text-fg",
  ghost: "text-fg-muted hover:text-fg",
};

const toneText: Record<ButtonTone, string> = {
  danger: "text-fg-muted hover:text-danger",
  accent: "text-accent hover:text-accent-hover",
  success: "text-success",
};

export function buttonClasses(variant: ButtonVariant, tone?: ButtonTone): string {
  const text = variant === "secondary" || variant === "ghost" ? (tone ? toneText[tone] : neutralText[variant]) : "";
  return [variantBase[variant], text].filter(Boolean).join(" ");
}
