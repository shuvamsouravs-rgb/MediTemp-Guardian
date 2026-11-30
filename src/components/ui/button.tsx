import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/src/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 disabled:pointer-events-none disabled:opacity-50 shrink-0 cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-cyan-500 text-slate-950 hover:bg-cyan-400 font-semibold',
        secondary: 'bg-[#122340] text-slate-100 border border-[#1E3356] hover:bg-[#182E54] hover:border-[#2B4878]',
        outline: 'border border-[#1E3356] bg-transparent text-slate-200 hover:bg-[#10203C] hover:text-white',
        ghost: 'text-slate-300 hover:bg-[#10203C] hover:text-white',
        destructive: 'bg-red-600/90 text-white hover:bg-red-500',
        warning: 'bg-amber-500 text-slate-950 hover:bg-amber-400 font-semibold',
        success: 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 font-semibold',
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
