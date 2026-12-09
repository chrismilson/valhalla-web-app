import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export type MarkerColor =
  | 'green'
  | 'purple'
  | 'blue'
  | 'red'
  | 'grey'
  | 'orange'
  | 'teal'
  | 'pink';

const markerIconVariants = cva('relative cursor-pointer w-[35px] h-[45px]', {
  variants: {
    color: {
      green: '[&_path]:fill-[#28a745]',
      purple: '[&_path]:fill-[#6f42c1]',
      blue: '[&_path]:fill-[#007bff]',
      red: '[&_path]:fill-[#dc3545]',
      grey: '[&_path]:fill-[#6c757d]',
      orange: '[&_path]:fill-[#fd7e14]',
      teal: '[&_path]:fill-[#20c997]',
      pink: '[&_path]:fill-[#e83e8c]',
    },
    // 'candidate' renders geocode results that are not (yet) selected:
    // smaller and semi-transparent so they read as provisional.
    variant: {
      solid: '',
      candidate: 'scale-75 origin-bottom opacity-60',
    },
  },
  defaultVariants: {
    color: 'green',
    variant: 'solid',
  },
});

interface MarkerIconProps extends VariantProps<typeof markerIconVariants> {
  number?: string;
  className?: string;
  onClick?: (event: React.MouseEvent<HTMLDivElement>) => void;
  /** Native hover tooltip, e.g. a Dawarich member's name + fix age. */
  title?: string;
}

const markerDotVariants = cva('', {
  variants: {
    color: {
      green: 'fill-[#28a745]',
      purple: 'fill-[#6f42c1]',
      blue: 'fill-[#007bff]',
      red: 'fill-[#dc3545]',
      grey: 'fill-[#6c757d]',
      orange: 'fill-[#fd7e14]',
      teal: 'fill-[#20c997]',
      pink: 'fill-[#e83e8c]',
    },
  },
  defaultVariants: {
    color: 'green',
  },
});

interface MarkerDotProps extends VariantProps<typeof markerDotVariants> {
  className?: string;
  onClick?: (event: React.MouseEvent<HTMLDivElement>) => void;
  /** Native hover tooltip, e.g. a Dawarich member's name + fix age. */
  title?: string;
}

// A person's last-known location: a solid dot centered in a wider,
// translucent halo of the same color. Reads as "someone is here" without
// competing with the numbered waypoint pins, and carries no annotation —
// the native hover tooltip (title) says who it is for. The svg carries the
// fill class so both circles inherit it; the halo tones it down via its
// opacity attribute.
export function MarkerDot({
  color,
  className,
  onClick,
  title,
}: MarkerDotProps) {
  return (
    <div
      className={cn('cursor-pointer', className)}
      aria-label={title ?? 'Map marker'}
      title={title}
      data-testid="marker-dot"
      onClick={onClick}
    >
      <svg
        width="36"
        height="36"
        viewBox="0 0 36 36"
        className={cn('drop-shadow-md', markerDotVariants({ color }))}
      >
        <circle cx="18" cy="18" r="16" opacity="0.3" />
        <circle cx="18" cy="18" r="6.5" stroke="#fff" strokeWidth="2" />
      </svg>
    </div>
  );
}

export function MarkerIcon({
  color,
  variant,
  number,
  className,
  onClick,
  title,
}: MarkerIconProps) {
  return (
    <div
      className={cn(markerIconVariants({ color, variant, className }))}
      aria-label={number ? `Map marker ${number}` : 'Map marker'}
      title={title}
      data-candidate={variant === 'candidate' ? '' : undefined}
      onClick={onClick}
    >
      <svg
        width="35"
        height="45"
        viewBox="0 0 35 45"
        className="drop-shadow-md"
      >
        <path
          d="M17.5,0 C7.8,0 0,7.8 0,17.5 C0,30.6 17.5,45 17.5,45 S35,30.6 35,17.5 C35,7.8 27.2,0 17.5,0 Z"
          stroke="#fff"
          strokeWidth="2"
        />
      </svg>
      {number && (
        <div className="absolute top-2 left-0 w-[35px] text-center text-white font-bold text-base pointer-events-none">
          {number}
        </div>
      )}
    </div>
  );
}
