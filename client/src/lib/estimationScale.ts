import { ESTIMATION_SCALES } from '@/lib/gameTypes';
import type { EstimationSettings } from '@/lib/gameTypes';

/**
 * The deck a lobby votes with. No settings means the Fibonacci deck, the
 * same one the server validates against. (It used to be a 0..89 list whose
 * 0 and 89 the server refused, so those votes were dropped.)
 */
export function getScoringOptions(settings?: EstimationSettings | null): (number | string)[] {
  if (!settings) {
    return ESTIMATION_SCALES.fibonacci.options;
  }

  const scale = ESTIMATION_SCALES[settings.scaleType];

  if (settings.scaleType === 'tshirt' && settings.customTshirtMapping) {
    // Custom T-shirt sizes, in order
    return ['XS', 'S', 'M', 'L', 'XL'];
  }

  return scale.options;
}

/** Button label for an option: T-shirt sizes show their point value. */
export function getScoreDisplayText(
  option: number | string,
  settings?: EstimationSettings | null,
): string {
  if (option === '?') return '?';
  if (typeof option === 'string') {
    const customMapping = settings?.customTshirtMapping;
    const defaultMapping = ESTIMATION_SCALES.tshirt.pointMapping;
    const points = customMapping?.[option] ?? defaultMapping?.[option] ?? 0;
    return `${option} (${points}pt)`;
  }
  return option.toString();
}

/** The story-point value sent to the server for a picked option ('?' passes through). */
export function toSubmittedScore(
  option: number | string,
  settings?: EstimationSettings | null,
): number | '?' {
  if (typeof option === 'string' && option !== '?') {
    const mapping = settings?.customTshirtMapping || ESTIMATION_SCALES.tshirt.pointMapping!;
    return mapping[option] || 0;
  }
  return option as number | '?';
}
