import React from "react";
import { cn } from "@/lib/utils";
import { motion, HTMLMotionProps } from "framer-motion";

export const TacticalCard = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "bg-card border border-border/50 tactical-border p-4 relative overflow-hidden group",
        className
      )}
      {...props}
    >
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
      {props.children}
    </div>
  )
);
TacticalCard.displayName = "TacticalCard";

export const TacticalButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'destructive' | 'outline' | 'ghost'; size?: 'default' | 'sm' | 'lg' }>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => {
    const variants = {
      default: "bg-primary text-primary-foreground hover:bg-primary/90 glow-primary",
      destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90 glow-destructive",
      outline: "border-2 border-primary/50 text-primary hover:bg-primary/10",
      ghost: "text-muted-foreground hover:text-primary hover:bg-primary/10",
    };

    const sizes = {
      default: "px-4 py-2 text-sm",
      sm: "px-3 py-1.5 text-xs",
      lg: "px-6 py-3 text-base",
    };

    return (
      <button
        ref={ref}
        className={cn(
          "uppercase tracking-wider font-bold transition-all duration-200 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
TacticalButton.displayName = "TacticalButton";

export const Badge = ({ className, children, variant = 'default' }: { className?: string, children: React.ReactNode, variant?: 'default' | 'destructive' | 'outline' | 'warning' }) => {
  const variants = {
    default: "bg-primary/20 text-primary border border-primary/30",
    destructive: "bg-destructive/20 text-destructive border border-destructive/30",
    warning: "bg-orange-500/20 text-orange-500 border border-orange-500/30",
    outline: "border border-border text-muted-foreground",
  };
  return (
    <span className={cn("px-2 py-0.5 text-xs font-bold uppercase tracking-wider rounded-sm flex items-center gap-1 w-fit", variants[variant], className)}>
      {children}
    </span>
  );
};
