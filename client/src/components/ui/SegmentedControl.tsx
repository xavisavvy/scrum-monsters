import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';

interface SegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (v: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
  ariaLabel: string;
}

export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
}: SegmentedControlProps<T>) {
  return (
    <RadioGroupPrimitive.Root
      aria-label={ariaLabel}
      value={value}
      onValueChange={(v) => onValueChange(v as T)}
      className="grid grid-flow-col auto-cols-fr gap-2"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <RadioGroupPrimitive.Item
            key={option.value}
            value={option.value}
            className="min-h-[44px] bg-gray-800 border border-gray-600 text-sm font-jrpg text-white data-[state=checked]:border-yellow-400 data-[state=checked]:text-yellow-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#16213e]"
          >
            {selected ? `✓ ${option.label}` : option.label}
          </RadioGroupPrimitive.Item>
        );
      })}
    </RadioGroupPrimitive.Root>
  );
}
