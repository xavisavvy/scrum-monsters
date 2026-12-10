/**
 * Where an avatar is drawn on this screen.
 *
 * Avatar positions are screen pixels with y counted up from the bottom of the window.
 * PlayerCharacter clamps them twice before drawing, so the drawn box can differ from the
 * raw position. Anything that has to line up with a drawn avatar (a shot leaving it, a
 * shot hitting it) uses this, so it matches what PlayerCharacter renders.
 */
export interface AvatarBox {
  left: number;
  top: number;
}

export function avatarScreenBox(
  position: { x: number; y: number },
  containerWidth: number,
  containerHeight: number,
  characterSize: number,
  jumpHeight = 0,
): AvatarBox {
  const x = Math.max(10, Math.min(position.x, containerWidth - characterSize - 10));
  const y = Math.max(50, Math.min(position.y, containerHeight - characterSize - 100));
  return {
    left: Math.max(100, Math.min(x, containerWidth - 200)),
    top: Math.max(100, Math.min(containerHeight - y - characterSize - jumpHeight, containerHeight - 200)),
  };
}

/** Centre of the drawn avatar, in top-left-origin screen pixels (the frame projectiles use). */
export function avatarScreenCenter(
  position: { x: number; y: number },
  containerWidth: number,
  containerHeight: number,
  characterSize: number,
): { x: number; y: number } {
  const box = avatarScreenBox(position, containerWidth, containerHeight, characterSize);
  return { x: box.left + characterSize / 2, y: box.top + characterSize / 2 };
}
