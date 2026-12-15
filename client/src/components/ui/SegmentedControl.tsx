import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';

interface SegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (v: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
  ariaLabel: string;
  /** Lay the options out in this many columns (wrapping onto more rows). Default: one row. */
  columns?: 2;
}

export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  columns,
}: SegmentedControlProps<T>) {
  return (
    <RadioGroupPrimitive.Root
      aria-label={ariaLabel}
      value={value}
      onValueChange={(v) => onValueChange(v as T)}
      className={columns === 2 ? 'grid grid-cols-2 gap-2' : 'grid grid-flow-col auto-cols-fr gap-2'}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <RadioGroupPrimitive.Item
            key={option.value}
            value={option.value}
            className="relative min-h-[44px] px-1 whitespace-nowrap bg-gray-800 border border-gray-600 text-xs font-jrpg text-white data-[state=checked]:border-yellow-400 data-[state=checked]:text-yellow-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#16213e]"
          >
            {/* The ✓ sits in the corner so it takes no label width; aria-checked carries the state for screen readers. */}
            {selected && (
              <span aria-hidden="true" className="absolute top-0.5 left-1 text-[10px] leading-none">
                {'✓ '}
              </span>
            )}
            {option.label}
          </RadioGroupPrimitive.Item>
        );
      })}
    </RadioGroupPrimitive.Root>
  );
}
