import { useCallback, useState, type MouseEvent, type PointerEvent } from 'react';
import { useReducedMotion } from 'framer-motion';
import { HealthBar } from '@/components/ui/HealthBar';
import { getBossImage } from '@/lib/bossAssets';
import { useBossEffects } from '@/lib/hooks/useBossEffects';
import { useBossEffect } from '@/lib/hooks/useBossEffectSeconds';
import { usePhaseLook } from '@/lib/hooks/usePhaseLook';
import type { Boss } from '@/lib/gameTypes';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useGameState } from '@/lib/stores/useGameState';
import { BOSS_INTRO_TEXT, BOSS_NAMES } from '@shared/bossCopy';
import { bossTypeFromSprite } from '@shared/bossTypes';
import { DownedOverlay } from '../DownedOverlay';
import { ExplosionAnimation } from '../ExplosionAnimation';
import { FloatingDamage } from '../FloatingDamage';
import { LimitBreak } from './LimitBreak';
import { usePhoneArena, type Point } from './phoneArena';
import { WarningLine } from './WarningLine';
import './phone-heroes.css';

const CRIT_POPUP_MS = 1200;
const noop = () => {};

/** Your own knockdown. Beside the sprite box, not in it: a button hides its text. */
function OwnDown() {
  const down = useGameState(s => {
    const id = s.currentPlayer?.id;
    return !!id && !!s.currentLobby?.playerCombatStates?.[id]?.isDowned;
  });
  const reviveEndsAt = useGameState(
    s => s.currentLobby?.playerCombatStates?.[s.currentPlayer?.id ?? '']?.reviveEndsAt,
  );
  const alreadyRevived = useGameState(
    s => !!s.currentLobby?.playerCombatStates?.[s.currentPlayer?.id ?? '']?.revivedBy,
  );
  return down ? (
    <div className="pb-downed">
      <DownedOverlay reviveEndsAt={reviveEndsAt} alreadyRevived={alreadyRevived} compact />
    </div>
  ) : null;
}

/** The HP bar, outlined in teal while the boss is exposed. Apart, so a tick redraws only this. */
function BossHp({ boss, name }: { boss: Boss; name: string }) {
  const exposed = useBossEffect('exposed') !== null;
  return (
    <div
      data-testid="boss-hp"
      data-hint-target="boss-health"
      style={exposed ? { outline: '2px solid #2DD4BF', outlineOffset: '1px' } : undefined}
    >
      <HealthBar value={boss.currentHealth} max={boss.maxHealth} showValue size="md" label={`${name} HP`} />
    </div>
  );
}

/**
 * Boss header and sprite box: two grid items of the phone battle. The box is the
 * one place a phone attacks the boss from (D-07).
 */
export function PhoneBossArea() {
  const boss = useGameState(s => s.currentLobby?.boss);
  return boss ? <BossArea boss={boss} /> : null;
}

function BossArea({ boss }: { boss: Boss }) {
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const spectator = useGameState(s => s.currentPlayer?.team === 'spectators');
  const arena = usePhoneArena();
  // Every phase mounts this again, and a mount with a defeated boss replays its
  // death. Desktop shows no boss while revealing, so stay quiet then.
  const revealing = gamePhase === 'reveal' || gamePhase === 'scoring';
  const {
    isDamaged, flash, isDeathAnimationActive, isBossDead, activeCrit, clearCrit, hitNumbers, misses,
  } = useBossEffects(revealing ? { ...boss, defeated: false } : boss);
  const phaseLook = usePhaseLook(isBossDead);
  const prefersReduced = useReducedMotion();
  const animations = useQuality(s => s.animations);
  const reduced = !!prefersReduced || animations === 'reduced';
  const [imageError, setImageError] = useState(false);

  const setBox = useCallback(
    (element: HTMLElement | null) => {
      arena.spriteBoxRef.current = element;
    },
    [arena],
  );

  const type = bossTypeFromSprite(boss.sprite);
  const name = type ? BOSS_NAMES[type] : boss.name;
  const intro = type && BOSS_INTRO_TEXT[type];
  const image = getBossImage(boss.sprite);

  const tap = (point: Point) => {
    arena.onSpriteTap.current(point);
    // A dead or phased-out boss can't be hit, so it doesn't flash.
    if (!isBossDead && phaseLook.state !== 'out') flash();
  };
  const handlePointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    // A phone browser can hand the box a finger that landed just beside it, on
    // the warning line say. That is not a tap on the boss (D-07).
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x >= left && x <= right && y >= top && y <= bottom) tap({ x, y });
  };
  // A pointer press was handled above; detail 0 is a keyboard or screen reader.
  const handleClick = (event: MouseEvent<HTMLElement>) => {
    if (event.detail !== 0) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    tap({ x: left + width / 2, y: top + height / 2 });
  };

  const sprite = (
    <>
      <div className="pb-stage">
        <div
          data-testid="boss-phase-wrapper"
          data-phase-state={phaseLook.state}
          className={`pb-phase ${phaseLook.className}`}
          style={phaseLook.style}
        >
          <img
            src={image}
            alt={name}
            draggable={false}
            className={[
              'pb-boss',
              isDamaged ? (reduced ? '' : 'boss-damaged') : !reduced && !boss.defeated ? 'boss-hovering' : '',
              isDeathAnimationActive ? 'boss-death-animation' : '',
            ].join(' ')}
            style={{
              transition: isDamaged || isDeathAnimationActive ? 'none' : 'all 0.3s ease',
              transform: isDeathAnimationActive
                ? 'scale(1.2) rotate(360deg)'
                : isDamaged ? 'scale(1.15)' : undefined,
              filter: isDeathAnimationActive
                ? 'brightness(1.8) contrast(1.5) saturate(2) drop-shadow(0 0 20px #ff0000)'
                : isBossDead
                ? 'grayscale(0.8) brightness(0.6)'
                : isDamaged ? 'brightness(2.5) contrast(2) saturate(1.5) hue-rotate(15deg)' : 'none',
              opacity: isDeathAnimationActive ? 0 : isBossDead ? 0.6 : 1,
              animation: isDeathAnimationActive
                ? 'boss-death-sequence 3s ease-out forwards, boss-death-flicker 0.2s linear infinite'
                : undefined,
              visibility: imageError ? 'hidden' : undefined,
            }}
            onError={() => {
              console.error(`Failed to load boss image: ${boss.sprite}`);
              setImageError(true);
            }}
          />
          {phaseLook.glitching &&
            ['boss-glitch-slice-a', 'boss-glitch-slice-b'].map(slice => (
              <img key={slice} src={image} alt="" aria-hidden="true" className={`boss-glitch-slice ${slice}`} />
            ))}
        </div>
        {imageError && <span className="pb-boss-mark" aria-hidden="true">👾</span>}
        {boss.currentHealth <= 0 && !isDeathAnimationActive && (
          <span className="pb-boss-mark" aria-hidden="true">💀</span>
        )}
        {boss.phase > 1 && <span className="pb-boss-ring" aria-hidden="true" />}
        {isDeathAnimationActive && <ExplosionAnimation isActive onComplete={noop} />}
      </div>

      <div className="pb-popups" data-over-boss="">
        {activeCrit && (
          <FloatingDamage
            key={activeCrit.id}
            amount={activeCrit.amount}
            type="crit"
            centered
            startPosition={{ x: 0, y: 0 }}
            duration={CRIT_POPUP_MS}
            onComplete={clearCrit}
          />
        )}
        {hitNumbers.map(hit => (
          <div key={hit.id} className="damage-animation pb-hit" style={{ left: hit.x, top: hit.y }}>
            -{hit.damage}
          </div>
        ))}
        {misses.map(miss => (
          <FloatingDamage
            key={miss.id}
            amount={0}
            type="miss"
            centered
            startPosition={{ x: miss.x, y: miss.y }}
            onComplete={noop}
          />
        ))}
      </div>
      <LimitBreak />
    </>
  );

  return (
    <>
      <div className="pb-header">
        <div className="pb-name-row">
          <h2 data-testid="boss-name" className="pb-name">{name}</h2>
        </div>
        {/* The intro card closes too soon for some screen readers, so its text stays here. */}
        {intro && <p className="sr-only">{intro}</p>}
        <BossHp boss={boss} name={name} />
        <WarningLine />
      </div>
      {gamePhase === 'battle' ? (
        <button
          type="button"
          ref={setBox}
          className="pb-sprite"
          data-testid="sprite-box"
          aria-label={`${spectator ? 'Heal' : 'Attack'} ${name}`}
          onPointerDown={handlePointerDown}
          onClick={handleClick}
          // One press, one shot: a held Enter would click over and over.
          onKeyDown={event => event.repeat && event.preventDefault()}
        >
          {sprite}
        </button>
      ) : (
        <div ref={setBox} className="pb-sprite" data-testid="sprite-box">
          {sprite}
        </div>
      )}
      {gamePhase === 'battle' && <OwnDown />}
    </>
  );
}
