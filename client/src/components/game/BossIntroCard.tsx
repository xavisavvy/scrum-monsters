import { useEffect, useRef } from 'react';
import { BOSS_INTRO_TEXT, BOSS_NAMES } from '@shared/bossCopy';
import { BOSS_INTRO_MS, bossTypeFromSprite } from '@shared/bossTypes';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getBossImage } from '@/lib/bossAssets';
import { useBossIntro } from '@/lib/stores/useBossIntro';
import { useGameState } from '@/lib/stores/useGameState';

/** A press that starts sooner than this can't close the card. */
const ARM_MS = 400;
const DISMISS_KEYS = new Set(['Escape', 'Enter', ' ']);
const PRESS_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'] as const;

/**
 * Takes every press on the card before anything else sees it, so the press that
 * closes it can't also shoot, cast or vote. Capture on window runs ahead of all
 * document and bubble listeners, React's included. The card closes on release,
 * so the whole press is taken while these are still attached.
 */
function listenForDismissal(getCard: () => HTMLElement | null, dismiss: () => void): () => void {
  const openedAt = Date.now();
  const armed = () => Date.now() - openedAt >= ARM_MS;
  /** Keys whose keydown was taken here; the value says whether release closes. */
  const keys = new Map<string, boolean>();
  let pressTooEarly = false;

  // The card, or its backdrop (the portal element before it). A dialog above the
  // card, such as the reconnection one, keeps its own presses.
  const onCard = (target: EventTarget | null) => {
    const card = getCard();
    return !!card && target instanceof Node && (card.contains(target) || target === card.previousElementSibling);
  };
  const take = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!DISMISS_KEYS.has(event.key)) return;
    if (!onCard(event.target) && event.target !== document.body) return;
    take(event);
    if (!event.repeat) keys.set(event.key, armed());
  };
  const onKeyUp = (event: KeyboardEvent) => {
    const closes = keys.get(event.key);
    if (closes === undefined) return;
    keys.delete(event.key);
    take(event);
    if (closes) dismiss();
  };
  const onPress = (event: Event) => {
    if (!onCard(event.target)) return;
    // preventDefault on pointerdown keeps focus where it is; click still fires.
    take(event);
    if (event.type === 'pointerdown') pressTooEarly = !armed();
    if (event.type !== 'click') return;
    const tooEarly = pressTooEarly || !armed();
    pressTooEarly = false;
    if (!tooEarly) dismiss();
  };

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  PRESS_EVENTS.forEach((type) => window.addEventListener(type, onPress, true));
  return () => {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    PRESS_EVENTS.forEach((type) => window.removeEventListener(type, onPress, true));
  };
}

/** Introduces a new boss while the server holds the round timer (Phase 59 D-15, D-22). */
export function BossIntroCard() {
  const bossId = useGameState((s) => s.currentLobby?.bossIntro?.bossId);
  const bossSprite = useGameState((s) => s.currentLobby?.bossIntro?.sprite);
  const inBattle = useGameState((s) => s.currentLobby?.gamePhase === 'battle' && s.currentLobby.gameMode !== 'simple');
  const choosingAvatar = useGameState((s) => s.currentPlayer?.hasSelectedAvatar === false);
  const openBossId = useBossIntro((s) => s.openBossId);
  const openedAt = useBossIntro((s) => s.openedAt);
  const sprite = useBossIntro((s) => s.sprite);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const { dismissed, open, dismiss } = useBossIntro.getState();
    if (!inBattle || !bossId || !bossSprite || dismissed.has(bossId)) return;
    const type = bossTypeFromSprite(bossSprite);
    if (!type || !BOSS_INTRO_TEXT[type]) return;
    // Someone joining mid-round gets no card, not a late one after choosing.
    if (choosingAvatar) dismiss(bossId);
    else open(bossId, bossSprite);
  }, [bossId, bossSprite, inBattle, choosingAvatar]);

  useEffect(() => {
    if (openBossId && !inBattle) useBossIntro.getState().dismiss();
  }, [openBossId, inBattle]);

  // Its own clock from the moment it opens: an update that drops bossIntro early
  // doesn't cut it short, and no server time is compared. It keeps running while the
  // player is on another page, so coming back later doesn't show the card again.
  useEffect(() => {
    if (!openBossId) return;
    const dismiss = () => useBossIntro.getState().dismiss(openBossId);
    const timer = setTimeout(dismiss, Math.max(0, openedAt + BOSS_INTRO_MS - Date.now()));
    const stopListening = listenForDismissal(() => cardRef.current, dismiss);
    return () => {
      clearTimeout(timer);
      stopListening();
    };
  }, [openBossId, openedAt]);

  const type = bossTypeFromSprite(sprite ?? undefined);
  if (!sprite || !type) return null;
  const image = getBossImage(sprite);

  return (
    <Dialog open={openBossId !== null && inBattle && Date.now() < openedAt + BOSS_INTRO_MS}>
      <DialogContent ref={cardRef} size="sm">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold leading-[1.4] sm:text-xl">{BOSS_NAMES[type]}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col items-center gap-4 [@media(max-height:500px)]:flex-row">
            {/* A fixed box: nothing moves when the art arrives, and it stays empty if it doesn't. */}
            <div className="h-48 w-48 shrink-0 sm:h-64 sm:w-64 [@media(max-height:500px)]:h-36 [@media(max-height:500px)]:w-36">
              <img
                key={image}
                src={image}
                alt=""
                className="pixelated h-full w-full object-contain"
                style={{ imageRendering: 'pixelated' }}
                onError={(e) => {
                  e.currentTarget.style.visibility = 'hidden';
                }}
              />
            </div>
            <DialogDescription className="min-w-0 self-stretch text-sm leading-normal text-jrpg-text sm:text-sm [@media(max-height:500px)]:flex-1 [@media(max-height:500px)]:self-center">
              {BOSS_INTRO_TEXT[type]}
            </DialogDescription>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
