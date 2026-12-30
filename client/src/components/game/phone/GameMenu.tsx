import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { HelpCircle, Menu, Music, RotateCcw, Settings, Volume2, VolumeX } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SettingsPopover } from '@/components/ui/SettingsPopover';
import { useMusicStatus } from '@/lib/hooks/useMusicStatus';
import { useTutorialReplay } from '@/lib/hooks/useTutorialReplay';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useAudio } from '@/lib/stores/useAudio';
import { cn } from '@/lib/utils';

/*
 * The one menu of the phone screens (battle, lobby, results):
 *
 *   const [open, setOpen] = useState(false);
 *   <MenuButton aria-expanded={open} onClick={() => setOpen(true)} />
 *   <GameMenu open={open} onOpenChange={setOpen} closeKey={gamePhase}>
 *     <SoundRow />
 *     <SettingsRow />
 *     <HelpRows />
 *   </GameMenu>
 *
 * Styles come from styles/phone.css.
 */

/** Closes the menu and runs `action` once the dialog has given focus back. */
type CloseThen = (action: () => void) => void;

const CloseThenContext = createContext<CloseThen | null>(null);

function useCloseThen(): CloseThen {
  const closeThen = useContext(CloseThenContext);
  if (!closeThen) throw new Error('Menu rows must be inside GameMenu');
  return closeThen;
}

export const MenuButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ className, onClick, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      aria-label="Menu"
      aria-haspopup="dialog"
      data-hint-target="help-menu"
      data-testid="menu-button"
      className={cn(
        'phone-focus phone-tap flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border-2 border-[#333366] bg-[#16213e] text-gray-100',
        className,
      )}
      onClick={(e) => {
        // iOS does not focus a tapped button; the menu returns focus to it.
        e.currentTarget.focus({ preventScroll: true });
        onClick?.(e);
      }}
      {...props}
    >
      <Menu className="h-5 w-5" aria-hidden="true" />
    </button>
  ),
);
MenuButton.displayName = 'MenuButton';

export function GameMenu({
  open,
  onOpenChange,
  children,
  closeKey,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  /** The game phase: the menu closes when it changes. */
  closeKey?: string;
}) {
  const pending = useRef<(() => void) | null>(null);
  const lastKey = useRef(closeKey);

  useEffect(() => {
    if (lastKey.current === closeKey) return;
    lastKey.current = closeKey;
    if (open) onOpenChange(false);
  }, [closeKey, open, onOpenChange]);

  const closeThen: CloseThen = (action) => {
    pending.current = action;
    onOpenChange(false);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          size="sm"
          aria-describedby={undefined}
          onCloseAutoFocus={() => {
            const action = pending.current;
            pending.current = null;
            // Focus goes back right after this handler; act once it has.
            if (action) window.setTimeout(action, 0);
          }}
        >
          <DialogHeader>
            <DialogTitle>Menu</DialogTitle>
          </DialogHeader>
          {/* Sideways the last row must not hide below the edge. */}
          <DialogBody className="flex flex-col gap-2 [@media(max-height:400px)]:gap-0 [@media(max-height:400px)]:py-2">
            <CloseThenContext.Provider value={closeThen}>{children}</CloseThenContext.Provider>
          </DialogBody>
        </DialogContent>
      </Dialog>
      {/* Outside the dialog: the panel must outlive the menu that opened it. */}
      <SettingsPopover trigger="hidden" />
    </>
  );
}

export function MenuRow({
  icon: Icon,
  label,
  onSelect,
  tone,
  pressed,
  closeFirst = false,
}: {
  icon: LucideIcon;
  label: string;
  onSelect: () => void;
  tone?: 'danger';
  pressed?: boolean;
  /** Close the menu, then run onSelect. Use it when onSelect opens something. */
  closeFirst?: boolean;
}) {
  const closeThen = useCloseThen();
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => (closeFirst ? closeThen(onSelect) : onSelect())}
      className={cn(
        'phone-row phone-focus phone-tap rounded hover:bg-white/10',
        tone === 'danger' ? 'text-[--jrpg-text-danger]' : 'text-gray-100',
      )}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{label}</span>
    </button>
  );
}

/** The line above a destructive row. */
export function MenuDivider() {
  return <hr className="shrink-0 border-t-2 border-[#333366]" />;
}

/** Mutes all sound, as MuteButton does. */
export function SoundRow() {
  const muted = useAudio((s) => s.effectiveVolume() === 0);
  const toggleMute = useAudio((s) => s.toggleMute);
  return (
    <MenuRow
      icon={muted ? VolumeX : Volume2}
      label={muted ? 'Sound off' : 'Sound on'}
      pressed={muted}
      onSelect={toggleMute}
    />
  );
}

export function SettingsRow() {
  return (
    <MenuRow
      icon={Settings}
      label="Settings"
      closeFirst
      onSelect={() => useQuality.getState().setSettingsOpen(true)}
    />
  );
}

export function HelpRows() {
  const { replay, resetAll } = useTutorialReplay();
  return (
    <>
      <MenuRow icon={HelpCircle} label="Replay tutorial" closeFirst onSelect={replay} />
      <MenuRow icon={RotateCcw} label="Reset all hints" onSelect={resetAll} />
    </>
  );
}

export function MusicStatusRow() {
  const status = useMusicStatus();
  if (!status) return null;
  return (
    <p className="phone-row text-gray-300">
      <Music className="h-5 w-5 shrink-0" aria-hidden="true" />
      {status}
    </p>
  );
}
