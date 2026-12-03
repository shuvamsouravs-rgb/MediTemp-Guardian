import * as React from 'react';
import { cn } from '@/src/lib/utils';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex min-h-[40px] w-full rounded-xl dark:rounded-lg border border-[var(--mt-border)] bg-[var(--mt-surface-solid)] px-3 py-2 text-sm text-[var(--mt-text)] placeholder:text-[var(--mt-text-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4169E1]/45 dark:focus-visible:ring-violet-400/55 focus-visible:border-[#4169E1] dark:focus-visible:border-violet-400 disabled:cursor-not-allowed disabled:opacity-50 transition-colors',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        'flex min-h-[80px] w-full rounded-xl dark:rounded-lg border border-[var(--mt-border)] bg-[var(--mt-surface-solid)] px-3 py-2 text-sm text-[var(--mt-text)] placeholder:text-[var(--mt-text-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4169E1]/45 dark:focus-visible:ring-violet-400/55 focus-visible:border-[#4169E1] dark:focus-visible:border-violet-400 disabled:cursor-not-allowed disabled:opacity-50 transition-colors',
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = 'Textarea';
