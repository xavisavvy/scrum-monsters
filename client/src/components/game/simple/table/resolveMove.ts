import type { AvatarClass } from '@shared/gameEvents';
import type { ThrowableId } from '@shared/throwableTypes';
import { CLASS_MOVES, resolveClassMove, type ClassMove } from './classMoves';

/** The move for a blocker the server named; none for a class this client lacks. */
export function resolveMove(
  blockerClass: AvatarClass | undefined,
  item: ThrowableId,
): ClassMove | undefined {
  if (!blockerClass || !Object.prototype.hasOwnProperty.call(CLASS_MOVES, blockerClass)) return;
  return resolveClassMove(blockerClass, item);
}
