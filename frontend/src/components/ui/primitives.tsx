import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes } from "react";
import { forwardRef } from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "accent" | "secondary" | "outline" | "ghost" | "destructive";
  size?: "sm" | "md" | "lg";
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => {
    const variantClasses: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary: "bg-[#1d315f] text-white hover:bg-[#0f1b36] shadow-xs",
      accent: "bg-[#f3b131] text-[#0b1630] font-semibold hover:bg-[#e5a324] shadow-xs",
      secondary: "bg-[#eff1f5] text-[#0f1b36] hover:bg-[#e7e9ef]",
      outline: "border border-[#cfd5e3] bg-white text-[#1d315f] hover:bg-[#f6f7fa] hover:border-[#1d315f]/40",
      ghost: "text-[#334155] hover:bg-[#eff1f5] hover:text-[#0f1b36]",
      destructive: "bg-red-600 text-white hover:bg-red-700 shadow-xs",
    };

    const sizeClasses: Record<NonNullable<ButtonProps["size"]>, string> = {
      sm: "h-9 px-3.5 text-sm",
      md: "h-10 px-4.5 text-sm",
      lg: "h-11 px-5 text-base",
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d315f] disabled:pointer-events-none disabled:opacity-50",
          variantClasses[variant],
          sizeClasses[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "correm-card rounded-2xl border border-[#e7e9ef] bg-white shadow-[0_24px_60px_-40px_rgba(15,27,54,0.35)]",
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1 p-5 pb-3", className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-base font-semibold text-[#0f1b36]", className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5 pt-2", className)} {...props} />;
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={cn(
          "w-full min-h-11 rounded-xl border border-[#cfd5e3] bg-white px-3.5 py-2 text-base text-[#0f1b36] placeholder:text-[#7a8499] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1d315f] disabled:bg-[#eff1f5] disabled:opacity-60 aria-[invalid=true]:border-red-500",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={cn(
          "w-full min-h-11 rounded-xl border border-[#cfd5e3] bg-white px-3.5 py-2 text-base text-[#0f1b36] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1d315f] disabled:bg-[#eff1f5] disabled:opacity-60 aria-[invalid=true]:border-red-500",
          className
        )}
        {...props}
      >
        {children}
      </select>
    );
  }
);
Select.displayName = "Select";

export function Badge({
  variant = "neutral",
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: "income" | "expense" | "neutral" | "alert" }) {
  const styles = {
    income: "bg-emerald-50 text-emerald-700 border-emerald-200",
    expense: "bg-rose-50 text-rose-700 border-rose-200",
    neutral: "bg-[#eff1f5] text-[#1d315f] border-[#e7e9ef]",
    alert: "bg-[#fdf4e1] text-[#9a5800] border-[#f3b131]/50",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[variant],
        className
      )}
      {...props}
    />
  );
}
