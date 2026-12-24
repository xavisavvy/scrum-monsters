import { memo } from 'react';
import { gridToRects, type PixelGrid } from './throwArt';

interface PixelArtProps {
  grid: PixelGrid;
  /** Drawn width in CSS px; grids are square. */
  size: number;
  /** Mirror left to right. */
  flip?: boolean;
}

/** A string grid as crisp inline SVG. Decorative: callers supply any label. */
export const PixelArt = memo(function PixelArt({ grid, size, flip = false }: PixelArtProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${grid.rows[0].length} ${grid.rows.length}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', transform: flip ? 'scaleX(-1)' : undefined }}
    >
      {gridToRects(grid).map(({ x, y, w, fill }) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={w} height={1} fill={fill} />
      ))}
    </svg>
  );
});
