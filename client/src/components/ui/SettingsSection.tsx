import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** One titled group inside a settings panel. The title names the region for screen readers. */
export function SettingsSection({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn('min-w-0 space-y-3 rounded border border-[--jrpg-panel-border] bg-black/20 p-3 sm:p-4', className)}
    >
      <h3 id={id} className="text-xs font-bold leading-snug text-[--jrpg-text-accent] sm:text-sm">
        {title}
      </h3>
      {children}
    </section>
  );
}
