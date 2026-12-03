import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/src/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl dark:rounded-lg text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4169E1]/60 dark:focus-visible:ring-violet-400/70 disabled:pointer-events-none disabled:opacity-50 shrink-0 cursor-pointer',
  {
    variants: {
      variant: {
        default:
          'bg-[#4169E1] text-white hover:bg-[#3154C4] shadow-sm dark:bg-violet-600 dark:text-white dark:hover:bg-violet-500 dark:shadow-[0_0_20px_-4px_rgba(139,92,246,0.55)] font-semibold',
        secondary:
          'bg-[var(--mt-surface-alt)] text-[var(--mt-text)] border border-[var(--mt-border)] hover:bg-[var(--mt-surface-hover)] hover:border-[var(--mt-border-strong)]',
        outline:
          'border border-[var(--mt-border)] bg-transparent text-[var(--mt-text)] hover:bg-[var(--mt-surface-alt)]',
        ghost:
          'text-[var(--mt-text-muted)] hover:bg-[var(--mt-surface-alt)] hover:text-[var(--mt-text)]',
        destructive: 'bg-[#E5484D] text-white hover:bg-[#CE363B] dark:bg-red-600 dark:hover:bg-red-500 shadow-sm',
        warning: 'bg-[#F59E0B] text-[#172554] hover:bg-[#D97706] dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 font-semibold shadow-sm',
        success: 'bg-emerald-600 text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 font-semibold shadow-sm',
      },
      size: {
        default: 'min-h-[40px] px-4 py-2',
        sm: 'min-h-[36px] px-3 py-1.5 text-xs',
        lg: 'min-h-[44px] px-5 py-2.5',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
