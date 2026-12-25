import { afterEach, describe, expect, it } from 'vitest';
import { isOverlayKeyEvent } from './overlayKeys';

function keyFrom(selector: string): KeyboardEvent {
  let seen: KeyboardEvent | null = null;
  const listener = (e: Event) => { seen = e as KeyboardEvent; };
  window.addEventListener('keydown', listener);
  document.querySelector(selector)!.dispatchEvent(
    new KeyboardEvent('keydown', { code: 'Space', bubbles: true }),
  );
  window.removeEventListener('keydown', listener);
  return seen!;
}

describe('isOverlayKeyEvent', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it.each(['dialog', 'alertdialog', 'menu', 'listbox'])('claims keys pressed inside a %s', (role) => {
    document.body.innerHTML = `<div role="${role}"><p><button id="b">x</button></p></div>`;
    expect(isOverlayKeyEvent(keyFrom('#b'))).toBe(true);
  });

  it('leaves keys pressed in the game to the game, even while a panel is open', () => {
    document.body.innerHTML = '<div role="dialog"></div><div id="arena"></div>';
    expect(isOverlayKeyEvent(keyFrom('#arena'))).toBe(false);
    expect(isOverlayKeyEvent(keyFrom('body'))).toBe(false);
  });
});
