const OVERLAYS = '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]';

/**
 * True when a key press belongs to an open dialog, popover or menu. The game's
 * window-level shortcuts must leave those alone: they call preventDefault on Tab
 * and Space, which stopped keyboard users from moving through a panel or pressing
 * its buttons.
 */
export function isOverlayKeyEvent(event: KeyboardEvent): boolean {
  return event.target instanceof Element && event.target.closest(OVERLAYS) !== null;
}
