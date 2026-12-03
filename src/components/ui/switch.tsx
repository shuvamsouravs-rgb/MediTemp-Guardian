import * as React from 'react';
import * as SwitchPrimitives from '@radix-ui/react-switch';
import { cn } from '@/src/lib/utils';

export const Switch = React.forwardRef<
  React.ComponentRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      'peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-[var(--mt-border)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4169E1] dark:focus-visible:ring-violet-400 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-[#4169E1] dark:data-[state=checked]:bg-violet-500 data-[state=unchecked]:bg-[#E2E8F5] dark:data-[state=unchecked]:bg-[#161A40]',
      className
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        'pointer-events-none block h-4 w-4 rounded-full bg-white shadow-sm ring-0 transition-transform data-[state=checked]:translate-x-5.5 data-[state=unchecked]:translate-x-1'
      )}
    />
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;
