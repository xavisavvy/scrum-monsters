import React from 'react';

interface ActionButton {
  label: string;
  code: string;
  className?: string;
}

const DEFAULT_ACTION_BUTTONS: ActionButton[] = [
  { label: 'SHOOT', code: 'ControlLeft' },
  { label: 'JUMP', code: 'Space' },
  { label: 'SPECIAL', code: 'KeyQ', className: 'bg-purple-900/60 border-purple-400/50' },
];

interface KeyHandlers {
  onKeyDown: (code: string) => void;
  onKeyUp: (code: string) => void;
}

interface DpadProps extends KeyHandlers {
  /** Space between the buttons in px. */
  gap?: 4 | 8;
}

interface ActionPadProps extends KeyHandlers {
  actionButtons?: ActionButton[];
  /** Action button codes that are locked for now. */
  disabledCodes?: string[];
  /** Text size of the button labels. */
  labelClass?: string;
}

interface MobileControlsProps extends Omit<ActionPadProps, 'labelClass'> {
  isActive: boolean;
}

function makeButtonHandlers({ onKeyDown, onKeyUp }: KeyHandlers, code: string) {
  return {
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      onKeyDown(code);
      // The release then comes to this button even after the pointer has left it.
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      onKeyUp(code);
    },
    onPointerCancel: (e: React.PointerEvent) => {
      e.preventDefault();
      onKeyUp(code);
    },
  };
}

const preventMenu = (e: React.MouseEvent) => e.preventDefault();

const dpadButtonClass =
  'min-w-[48px] min-h-[48px] flex items-center justify-center ' +
  'bg-black/40 border-2 border-white/30 rounded-lg ' +
  'text-white font-bold text-base select-none ' +
  'active:bg-white/20';

const actionButtonClass =
  'min-w-[56px] min-h-[56px] flex items-center justify-center ' +
  'bg-black/40 border-2 border-white/30 rounded-lg ' +
  'text-white font-jrpg select-none ' +
  'active:bg-white/20';

/** The four arrow buttons, up above left, down and right. Sits wherever it is put. */
export function Dpad({ gap = 4, ...keys }: DpadProps) {
  const gapClass = gap === 8 ? 'gap-2' : 'gap-1';
  const arrow = (code: string, name: string, symbol: string) => (
    <button
      className={`${dpadButtonClass} pointer-events-auto`}
      style={{ touchAction: 'none' }}
      aria-label={name}
      {...makeButtonHandlers(keys, code)}
    >
      {symbol}
    </button>
  );

  return (
    <div className={`flex flex-col items-center ${gapClass} pointer-events-none`} onContextMenu={preventMenu}>
      {arrow('ArrowUp', 'Up', '▲')}
      {/* Middle row: Left + Down + Right */}
      <div className={`flex ${gapClass}`}>
        {arrow('ArrowLeft', 'Walk left', '◄')}
        {arrow('ArrowDown', 'Down', '▼')}
        {arrow('ArrowRight', 'Walk right', '►')}
      </div>
    </div>
  );
}

/** The action buttons in a row. Sits wherever it is put. */
export function ActionPad({
  actionButtons = DEFAULT_ACTION_BUTTONS,
  disabledCodes,
  labelClass = 'text-[10px]',
  ...keys
}: ActionPadProps) {
  return (
    <div className="flex gap-2 items-end pointer-events-none" onContextMenu={preventMenu}>
      {actionButtons.map((btn) => {
        const disabled = disabledCodes?.includes(btn.code) ?? false;
        const handlers = makeButtonHandlers(keys, btn.code);
        return (
          <button
            key={btn.code}
            className={`${actionButtonClass} ${labelClass} pointer-events-auto${btn.className ? ` ${btn.className}` : ''}${disabled ? ' opacity-50 cursor-not-allowed' : ''}`}
            style={{ touchAction: 'none' }}
            aria-disabled={disabled || undefined}
            {...handlers}
            // Only the press is dropped: a release still frees a button held when it locked.
            onPointerDown={disabled ? (e) => e.preventDefault() : handlers.onPointerDown}
          >
            {btn.label}
          </button>
        );
      })}
    </div>
  );
}

/** Both pads in the bottom corners, over whatever is behind them. */
export function MobileControls({ isActive, ...pads }: MobileControlsProps) {
  if (!isActive) return null;
  const { onKeyDown, onKeyUp } = pads;

  return (
    <div
      className="absolute inset-0 pointer-events-none z-40"
      onContextMenu={preventMenu}
    >
      {/* Left side - D-pad */}
      <div
        className="absolute bottom-0 left-6 pointer-events-none"
        style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}
      >
        <Dpad onKeyDown={onKeyDown} onKeyUp={onKeyUp} />
      </div>

      {/* Right side - Action buttons */}
      <div
        className="absolute bottom-0 right-6 pointer-events-none"
        style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}
      >
        <ActionPad {...pads} />
      </div>
    </div>
  );
}
