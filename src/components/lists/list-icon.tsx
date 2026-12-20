import { cn } from '@/lib/utils';

const sizeClasses = {
  sm: 'size-7 text-base',
  md: 'size-9 text-lg',
  lg: 'size-11 text-xl',
} as const;

export type ListIconSize = keyof typeof sizeClasses;

interface ListIconProps {
  emoji: string;
  size?: ListIconSize;
  className?: string;
}

// The solid, theme-aware circle behind a list's emoji. Used both in the
// Lists panel and on map markers so the two always look like the same pin.
export function ListIcon({ emoji, size = 'md', className }: ListIconProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full border border-border bg-background leading-none shadow-sm',
        sizeClasses[size],
        className
      )}
      aria-hidden="true"
    >
      <span className="block leading-none">{emoji}</span>
    </span>
  );
}
