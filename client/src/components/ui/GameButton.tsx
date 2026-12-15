import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useAudio } from '@/lib/stores/useAudio';
import { useQuality } from '@/lib/settings/qualitySettings';

const gameButtonVariants = cva(
  'jrpg-btn inline-flex items-center justify-center font-jrpg font-bold uppercase cursor-pointer border-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none disabled:shadow-none',
  {
    variants: {
      variant: {
        primary: 'retro-button text-jrpg-btn-primary-text',
        secondary: 'retro-button bg-gray-600 hover:bg-gray-500 text-white',
        accent: 'retro-button bg-jrpg-btn-danger text-jrpg-btn-danger-text',
        danger: 'retro-button bg-jrpg-btn-danger text-jrpg-btn-danger-text',
        ghost: 'bg-transparent border-gray-600 text-jrpg-text hover:bg-white/5',
      },
      size: {
        sm: 'px-3 py-2 min-h-[44px] min-w-[44px] text-xs',
        md: 'px-6 py-3 min-h-[44px] text-sm',
        lg: 'px-8 py-4 min-h-[44px] text-base',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface GameButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof gameButtonVariants> {
  playSound?: boolean;
}

const springTransition = { type: 'spring' as const, stiffness: 400, damping: 17 };

const GameButtonInner = React.forwardRef<HTMLButtonElement, GameButtonProps>(
  ({ className, variant, size, playSound = true, onClick, children, disabled, ...props }, ref) => {
    const prefersReducedMotion = useReducedMotion();
    const reducedSetting = useQuality(s => s.animations === 'reduced');

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (playSound) {
        useAudio.getState().playButtonSelect();
      }
      onClick?.(e);
    };

    const shouldAnimate = !disabled && !prefersReducedMotion;

    if (reducedSetting) {
      // Reduced/Low: a plain button, no framer-motion spring or gesture handlers.
      return (
        <button
          ref={ref}
          className={cn(gameButtonVariants({ variant, size }), className)}
          onClick={handleClick}
          disabled={disabled}
          {...props}
        >
          {children}
        </button>
      );
    }

    return (
      <motion.button
        ref={ref}
        className={cn(gameButtonVariants({ variant, size }), className)}
        onClick={handleClick}
        disabled={disabled}
        whileTap={shouldAnimate ? { scale: 0.92 } : undefined}
        whileHover={shouldAnimate ? { scale: 1.03 } : undefined}
        transition={springTransition}
        {...(props as React.ComponentProps<typeof motion.button>)}
      >
        {children}
      </motion.button>
    );
  }
);

GameButtonInner.displayName = 'GameButton';

export const GameButton = React.memo(GameButtonInner);
GameButton.displayName = 'GameButton';
