import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import { Check, Star } from 'lucide-react';
import { AVATAR_CLASSES, AvatarClass } from '@/lib/gameTypes';
import { getAvatarImage } from '@/lib/avatarImages';
import type { MasteryTier } from '@shared/classMasteryTypes';

interface AvatarGridProps {
  value: AvatarClass;
  onValueChange: (avatarClass: AvatarClass) => void;
  getTier: (avatarClass: AvatarClass) => MasteryTier | undefined;
}

/** The phone class picker: every portrait at once, in wrapping rows (6 + 5 upright, 4 + 4 + 3 sideways). */
export function AvatarGrid({ value, onValueChange, getTier }: AvatarGridProps) {
  return (
    <RadioGroupPrimitive.Root
      className="phone-avatar-grid"
      aria-label="Choose your class"
      data-hint-target="avatar-grid"
      data-testid="avatar-grid"
      value={value}
      onValueChange={(next) => onValueChange(next as AvatarClass)}
    >
      {(Object.keys(AVATAR_CLASSES) as AvatarClass[]).map((avatarClass) => {
        const { name, color } = AVATAR_CLASSES[avatarClass];
        const image = getAvatarImage(avatarClass);
        const tier = getTier(avatarClass);
        const ranked = tier === 'Expert' || tier === 'Master' ? tier : null;

        return (
          <RadioGroupPrimitive.Item
            key={avatarClass}
            value={avatarClass}
            aria-label={ranked ? `${name}, ${ranked}` : name}
            className="phone-avatar-cell phone-focus phone-tap"
          >
            {image ? (
              <img src={image} alt="" draggable={false} />
            ) : (
              <span className="phone-avatar-letter" style={{ backgroundColor: color }} aria-hidden="true">
                {name.charAt(0)}
              </span>
            )}
            {ranked && <Star className="phone-avatar-star" fill="currentColor" aria-hidden="true" />}
            <RadioGroupPrimitive.Indicator className="phone-avatar-check">
              <Check aria-hidden="true" />
            </RadioGroupPrimitive.Indicator>
          </RadioGroupPrimitive.Item>
        );
      })}
    </RadioGroupPrimitive.Root>
  );
}
