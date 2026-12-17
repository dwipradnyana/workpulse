import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export const controlBase =
  "w-full rounded-control border border-border bg-surface text-fg placeholder:text-fg-subtle transition-colors duration-150 outline-none hover:border-border-strong focus:border-accent focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  size?: "sm" | "md";
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ size = "md", className, ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={cn(controlBase, size === "sm" ? "h-8 px-2.5 text-[13px]" : "h-9 px-3 text-sm", className)}
      {...rest}
    />
  );
});
