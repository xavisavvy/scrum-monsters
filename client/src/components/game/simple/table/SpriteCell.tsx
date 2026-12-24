import type { AvatarClass } from '@shared/gameEvents';

interface SpriteCellProps {
  avatarClass: AvatarClass;
  /** Zero-based cell of the class's 4 x 4 sprite sheet. */
  row: number;
  col: number;
  /** Drawn width and height in CSS px. */
  size: number;
  mirrored?: boolean;
}

/** One still cell of a class sprite sheet. Decorative: no animation, no store. */
export function SpriteCell({ avatarClass, row, col, size, mirrored = false }: SpriteCellProps) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'block',
        width: size,
        height: size,
        backgroundImage: `url(/images/sprites/${avatarClass}.png)`,
        backgroundSize: '400% 400%',
        backgroundPosition: `${(col * 100) / 3}% ${(row * 100) / 3}%`,
        backgroundRepeat: 'no-repeat',
        imageRendering: 'pixelated',
        transform: mirrored ? 'scaleX(-1)' : undefined,
      }}
    />
  );
}
