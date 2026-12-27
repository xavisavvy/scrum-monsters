import React, { useEffect, useLayoutEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotion } from 'framer-motion';
import { useGameState, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';
import { FloatingDamage } from './FloatingDamage';
import { useAudio } from '@/lib/stores/useAudio';
import { Boss } from '@/lib/gameTypes';
import { ExplosionAnimation } from './ExplosionAnimation';
import { HealthBar } from '@/components/ui/HealthBar';
import { getBossImage, getLairBackground, hasHeadAtTop } from '@/lib/bossAssets';
import { BossStatusRow, usePhasedOutSeconds } from './BossStatusRow';
import { BOSS_INTRO_TEXT, BOSS_NAMES } from '@shared/bossCopy';
import { bossTypeFromSprite } from '@shared/bossTypes';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useIsMobile } from '@/hooks/use-is-mobile';

const CRIT_POPUP_MS = 1200;
const SLOW_TICK_MS = 250;
const PHASED_OPACITY = 0.35;
const PHASE_FADE_MS = 200;
/** Return speed when the team attack breaks the phase-out early. */
const PHASE_BREAK_MS = 120;
const PHASE_GLITCH_MS = 500;
const MAX_MISS_POPUPS = 3;
/** Popups float up 80px, and on a short screen the sprite starts above the top edge. */
const POPUP_MIN_TOP = 80;
/** How far a popup rises (the floatUp keyframes in index.css). */
const POPUP_RISE = 80;
/** Room for MISS under its starting line: the random offset (up to 40px) and the text. */
const MISS_ROOM = 60;

/**
 * Where MISS starts: the middle of the boss, or lower when the boss card is tall, so it
 * rises clear of the HP bar. With no such spot on the boss (a phone held sideways, where
 * the card covers it) MISS starts at the top like the damage numbers.
 */
function missTop(sprite: DOMRect, cardBottom: number, top: number): number {
  const start = Math.max(sprite.top + sprite.height / 2, cardBottom + POPUP_RISE);
  return start + MISS_ROOM <= sprite.bottom ? start : top;
}
const noop = () => {};

/** Phase 54 D-13: "Slowed Ns" chip while Aura of Dread's attack_slow is live. */
function SlowedChip() {
  const effects = useGameState(s => s.activeEffects[BOSS_EFFECT_KEY]);
  const [now, setNow] = useState(() => Date.now());
  const slow = effects?.find(e => e.effectType === 'attack_slow');

  // Tick only while an attack_slow entry exists; cleared on unmount (T-54-20).
  useEffect(() => {
    if (!slow) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), SLOW_TICK_MS);
    return () => clearInterval(id);
  }, [slow]);

  const live = !!slow && slow.expiresAt > now;
  const secs = live ? Math.ceil((slow.expiresAt - now) / 1000) : 0;
  return (
    <>
      {/* Announced once when the slow starts and once when it ends, not every second. */}
      <span className="sr-only" aria-live="polite">
        {live ? `Boss slowed for ${Math.ceil(slow.durationMs / 1000)} seconds` : ''}
      </span>
      {live && (
        <span
          data-testid="boss-slowed-chip"
          role="img"
          aria-label={`Boss slowed, ${secs}s left`}
          className="inline-block whitespace-nowrap bg-black bg-opacity-70 border-2 border-indigo-300 rounded px-2 py-1 text-indigo-100"
          style={{ fontFamily: '"Press Start 2P", monospace', fontSize: '0.75rem' }}
        >
          {'\u{1F40C}'} Slowed {secs}s
        </span>
      )}
    </>
  );
}

/**
 * Phase 59 D-03: how the sprite looks around a phase-out. Reduced animations
 * keeps the fade and drops the jitter and glitch.
 */
function usePhaseLook(isBossDead: boolean) {
  const effect = useGameState(s =>
    s.activeEffects[BOSS_EFFECT_KEY]?.find(e => e.effectType === 'phased_out'),
  );
  const warned = useGameState(s => s.specialWarning?.kind === 'phase_out');
  const live = usePhasedOutSeconds() !== null;
  const prefersReduced = useReducedMotion();
  const animations = useQuality(s => s.animations);
  const reduced = !!prefersReduced || animations === 'reduced';

  const state: 'solid' | 'warning' | 'out' = isBossDead
    ? 'solid'
    : live ? 'out' : warned ? 'warning' : 'solid';

  // An effect removed well before its expiry was broken by the team attack.
  const [previous, setPrevious] = useState(effect);
  const [fadeMs, setFadeMs] = useState(PHASE_FADE_MS);
  if (previous !== effect) {
    setPrevious(effect);
    const brokenEarly = !effect && !!previous && previous.expiresAt - Date.now() > 300;
    setFadeMs(brokenEarly ? PHASE_BREAK_MS : PHASE_FADE_MS);
  }

  // Glitch only at the start: a reconnect halfway through shows the fade alone.
  const startedAt = state === 'out' && !reduced ? effect?.startedAt : undefined;
  const [glitching, setGlitching] = useState(false);
  useEffect(() => {
    if (startedAt === undefined) return;
    const remaining = PHASE_GLITCH_MS - (Date.now() - startedAt);
    if (remaining <= 0) return;
    setGlitching(true);
    const id = setTimeout(() => setGlitching(false), remaining);
    return () => {
      clearTimeout(id);
      setGlitching(false);
    };
  }, [startedAt]);

  const jitter = state === 'warning' && !reduced;
  return {
    state,
    glitching,
    className: glitching ? 'relative boss-phase-glitch' : jitter ? 'boss-phase-jitter' : '',
    style: {
      opacity: state === 'out' ? PHASED_OPACITY : 1,
      transition: `opacity ${fadeMs}ms linear`,
    },
  };
}

/** CSS custom property on <html>: bottom edge (px) of the fullscreen boss card. */
export const BOSS_CARD_BOTTOM_VAR = '--boss-card-bottom';

interface BossDisplayProps {
  boss: Boss;
  onAttack?: () => void;
  fullscreen?: boolean;
}

export function BossDisplay({ boss, onAttack, fullscreen = false }: BossDisplayProps) {
  const [isDamaged, setIsDamaged] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [isDeathAnimationActive, setIsDeathAnimationActive] = useState(false);
  const [deathAnimationStarted, setDeathAnimationStarted] = useState(false);
  const { attackAnimations } = useGameState();
  const isMobile = useIsMobile();
  const { playExplosion, fadeOutBossMusicSlowly } = useAudio();
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastProcessedAttackId = useRef<string | null>(null);
  const deathAnimationRef = useRef<NodeJS.Timeout | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // Publish the card's real bottom edge so the battle side panel can start below it.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!fullscreen || !card) return;
    const root = document.documentElement;
    const publish = () =>
      root.style.setProperty(BOSS_CARD_BOTTOM_VAR, `${Math.ceil(card.getBoundingClientRect().bottom)}px`);
    publish();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
    observer?.observe(card);
    window.addEventListener('resize', publish);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', publish);
      root.style.removeProperty(BOSS_CARD_BOTTOM_VAR);
    };
  }, [fullscreen]);

  // Phase 54 D-11: gold CRIT! popup over the boss; seeded so remounts don't replay.
  const bossCrit = useGameState(s => s.bossCrit);
  const [activeCrit, setActiveCrit] = useState<typeof bossCrit>(null);
  const seenCritIdRef = useRef(bossCrit?.id);
  useEffect(() => {
    if (bossCrit && bossCrit.id !== seenCritIdRef.current) {
      seenCritIdRef.current = bossCrit.id;
      setActiveCrit(bossCrit);
    }
  }, [bossCrit]);
  const activeCritId = activeCrit?.id;
  const handleCritDone = useCallback(() => {
    setActiveCrit(cur => (cur?.id === activeCritId ? null : cur));
  }, [activeCritId]);
  // Your own hits on the boss, with the damage the server applied (crits use the popup above).
  const bossHits = attackAnimations.filter(a => a.kind === 'boss_hit');
  const hitNumbers = bossHits.filter(a => !a.isCrit);
  // Your own attacks that missed a phased-out boss.
  const misses = attackAnimations.filter(a => a.kind === 'boss_miss').slice(-MAX_MISS_POPUPS);
  const spriteAnchorRef = useRef<HTMLDivElement | null>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; missOffset: number } | null>(null);
  const missOffset = fullscreen ? (anchor?.missOffset ?? 0) : '50%';
  const popupContent = (
    <>
      {activeCrit && (
        <FloatingDamage
          key={activeCrit.id}
          amount={activeCrit.amount}
          type="crit"
          centered
          startPosition={{ x: 0, y: -40 }}
          duration={CRIT_POPUP_MS}
          onComplete={handleCritDone}
        />
      )}
      {hitNumbers.map(hit => (
        <div
          key={hit.id}
          className="damage-animation"
          style={{
            left: hit.x,
            top: hit.y,
            translate: '-50% 0',
            fontSize: '1.25rem',
            fontFamily: '"Press Start 2P", monospace',
            whiteSpace: 'nowrap',
            textShadow: '2px 2px 4px #000',
          }}
        >
          -{hit.damage}
        </div>
      ))}
      <div data-testid="boss-miss-popups" className="absolute left-0" style={{ top: missOffset }}>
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
    </>
  );
  const hasPopups = !!activeCrit || hitNumbers.length > 0 || misses.length > 0;

  // Fullscreen: the boss layer is pinned at z-index 0, so the battle sidebar (z-50) covered
  // popups near its edge. They render in a body portal instead, anchored to the top centre
  // of the boss sprite and stacked just above the sidebar.
  const latestPopupId =
    activeCrit?.id ?? misses[misses.length - 1]?.id ?? hitNumbers[hitNumbers.length - 1]?.id;
  useLayoutEffect(() => {
    if (!fullscreen || !latestPopupId) return;
    const rect = spriteAnchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const y = Math.max(POPUP_MIN_TOP, rect.top);
    const cardBottom = cardRef.current?.getBoundingClientRect().bottom ?? 0;
    setAnchor({ x: rect.left + rect.width / 2, y, missOffset: missTop(rect, cardBottom, y) - y });
  }, [fullscreen, latestPopupId]);
  const fullscreenPopups =
    fullscreen && hasPopups && anchor
      ? createPortal(
          <div
            data-testid="boss-popup-layer"
            className="pointer-events-none"
            style={{ position: 'fixed', left: anchor.x, top: anchor.y, width: 0, height: 0, zIndex: 55 }}
          >
            {popupContent}
          </div>,
          document.body,
        )
      : null;
  const inlinePopups = hasPopups && (
    <div className="absolute left-1/2 top-0 w-0 h-full pointer-events-none" style={{ zIndex: 60 }}>
      {popupContent}
    </div>
  );

  // No need to load explosion sound separately - using central audio store

  // Cleanup timeouts on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (deathAnimationRef.current) {
        clearTimeout(deathAnimationRef.current);
        deathAnimationRef.current = null;
      }
    };
  }, []);

  // Handle boss death animation trigger
  useEffect(() => {
    if (boss.defeated && !deathAnimationStarted) {
      setDeathAnimationStarted(true);
      setIsDeathAnimationActive(true);
      
      // Play multiple layered explosion sounds
      setTimeout(() => playExplosion(), 0);
      setTimeout(() => playExplosion(), 200);
      setTimeout(() => playExplosion(), 400);
      setTimeout(() => playExplosion(), 800);
      
      // Fade out boss music slowly over 5 seconds
      fadeOutBossMusicSlowly();
      
      // Reset death animation after it completes
      deathAnimationRef.current = setTimeout(() => {
        setIsDeathAnimationActive(false);
      }, 3000);
    }
    
    // Reset if boss is no longer defeated (new level)
    if (!boss.defeated && deathAnimationStarted) {
      setDeathAnimationStarted(false);
      setIsDeathAnimationActive(false);
      if (deathAnimationRef.current) {
        clearTimeout(deathAnimationRef.current);
        deathAnimationRef.current = null;
      }
    }
  }, [boss.defeated, deathAnimationStarted, playExplosion, fadeOutBossMusicSlowly]);

  // Flash and explode on each of your server-confirmed hits (boss_hit animations only:
  // the boss's own projectile hits on players also live in attackAnimations).
  useEffect(() => {
    const hits = attackAnimations.filter(a => a.kind === 'boss_hit');
    if (hits.length > 0) {
      const latestAttack = hits[hits.length - 1];
      
      // Only trigger flicker for new attacks, not repeated renders
      if (latestAttack.id !== lastProcessedAttackId.current) {
        lastProcessedAttackId.current = latestAttack.id;
        setIsDamaged(true);
        
        // Play explosion sound using central audio store
        playExplosion();
        
        // Clear any existing timeout
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
        }
        
        // Set new timeout and store reference for flickering effect
        timeoutRef.current = setTimeout(() => {
          setIsDamaged(false);
          timeoutRef.current = null;
        }, 300); // Slightly longer flash for projectile hits
      }
    }
  }, [attackAnimations, playExplosion]);

  const isBossDead = boss.defeated || boss.currentHealth <= 0;
  const phaseLook = usePhaseLook(isBossDead);

  const handleBossClick = () => {
    if (onAttack && !isBossDead) {
      onAttack();
      // A phased-out boss can't be hit, so it doesn't flash.
      if (phaseLook.state === 'out') return;
      setIsDamaged(true);

      // Clear any existing timeout
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      // Set new timeout and store reference
      timeoutRef.current = setTimeout(() => {
        setIsDamaged(false);
        timeoutRef.current = null;
      }, 500);
    }
  };

  const renderBossSprite = () => {
    const bossImage = getBossImage(boss.sprite);
    const lairBackground = getLairBackground(boss.sprite);
    // The phase-out look goes on a wrapper: the img's inline animation and
    // opacity would override classes.
    const wrapSprite = (img: React.ReactNode) => (
      <div
        data-testid="boss-phase-wrapper"
        data-phase-state={phaseLook.state}
        className={phaseLook.className}
        style={phaseLook.style}
      >
        {img}
        {phaseLook.glitching &&
          ['boss-glitch-slice-a', 'boss-glitch-slice-b'].map(slice => (
            <img key={slice} src={bossImage} alt="" aria-hidden="true" className={`boss-glitch-slice ${slice}`} />
          ))}
      </div>
    );
    
    if (fullscreen) {
      return (
        <div className="fixed inset-0 z-0">
          {/* Lair Background */}
          <img
            src={lairBackground}
            alt={`${boss.name} lair`}
            className="w-full h-full object-cover"
            style={{
              imageRendering: 'pixelated'
            }}
          />
          
          {/* Dimming overlay for better UI readability */}
          <div className="absolute inset-0 bg-black bg-opacity-20 pointer-events-none" />
          
          {/* Boss Sprite positioned in center */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className={hasHeadAtTop(boss.sprite) ? 'relative boss-below-card' : 'relative'} ref={spriteAnchorRef}>
              {/* Explosion Animation Overlay */}
              {isDeathAnimationActive && (
                <ExplosionAnimation 
                  isActive={isDeathAnimationActive} 
                  onComplete={() => {
                  }}
                />
              )}
              
              {wrapSprite(
                <img
                  src={bossImage}
                  alt={boss.name}
                  className={`boss-sprite ${isDamaged ? 'boss-damaged' : ''} ${!boss.defeated ? 'boss-hovering' : ''} ${isDeathAnimationActive ? 'boss-death-animation' : ''}`}
                  style={{
                    maxWidth: '400px',
                    maxHeight: '400px',
                    objectFit: 'contain',
                    imageRendering: 'pixelated',
                    transition: isDamaged || isDeathAnimationActive ? 'none' : 'all 0.3s ease',
                    transform: isDeathAnimationActive 
                      ? 'scale(1.2) rotate(360deg)' 
                      : isDamaged ? 'scale(1.15)' : 'scale(1)',
                    filter: isDeathAnimationActive
                      ? 'brightness(1.8) contrast(1.5) saturate(2) hue-rotate(0deg) drop-shadow(0 0 20px #ff0000)'
                      : isBossDead
                      ? 'grayscale(0.8) brightness(0.6)'
                      : isDamaged ? 'brightness(2.5) contrast(2) saturate(1.5) hue-rotate(15deg)' : 'none',
                    opacity: isDeathAnimationActive ? 0 : isBossDead ? 0.6 : 1,
                    animation: isDeathAnimationActive 
                      ? 'boss-death-sequence 3s ease-out forwards, boss-death-flicker 0.2s linear infinite' 
                      : 'none',
                    cursor: onAttack && !isBossDead ? 'pointer' : 'default',
                    pointerEvents: isBossDead ? 'none' : 'auto'
                  }}
                  onClick={handleBossClick}
                  onError={() => {
                    console.error(`Failed to load boss image: ${boss.sprite}`);
                    setImageError(true);
                  }}
                />
              )}
              
              {/* Defeated skull overlay — keyed on HP so it clears if boss is revived */}
              {boss.currentHealth <= 0 && !isDeathAnimationActive && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span style={{ fontSize: '6rem', filter: 'drop-shadow(0 0 12px rgba(0,0,0,0.8))' }}>💀</span>
                </div>
              )}

              {/* Fallback if boss image fails to load */}
              {imageError && (
                <div 
                  className="absolute inset-0 flex items-center justify-center"
                  style={{
                    cursor: onAttack ? 'pointer' : 'default',
                    pointerEvents: 'auto'
                  }}
                  onClick={handleBossClick}
                >
                  <div className="text-center text-white">
                    <div className="text-8xl mb-4">👾</div>
                    <div className="text-2xl">{boss.name}</div>
                  </div>
                </div>
              )}
              
              {/* Damage phase indicator around boss */}
              {boss.phase > 1 && (
                <div
                  className="absolute inset-0 border-4 border-orange-500 rounded-full pointer-events-none"
                  style={{
                    animation: 'pulse 8s infinite',
                    boxShadow: '0 0 30px rgba(255, 102, 0, 0.8)'
                  }}
                />
              )}
            </div>
          </div>
          
          {fullscreenPopups}
        </div>
      );
    }
    
    return (
      <div className="relative flex justify-center items-center" style={{ width: '300px', height: '300px' }}>
        {inlinePopups}
        {/* Explosion Animation Overlay for non-fullscreen */}
        {isDeathAnimationActive && (
          <ExplosionAnimation 
            isActive={isDeathAnimationActive} 
            onComplete={() => {
            }}
          />
        )}
        
        {wrapSprite(
          <img
            src={bossImage}
            alt={boss.name}
            className={`boss-sprite ${isDamaged ? 'boss-damaged' : ''} ${isDeathAnimationActive ? 'boss-death-animation' : ''}`}
            style={{
              maxWidth: '300px',
              maxHeight: '300px',
              objectFit: 'contain',
              imageRendering: 'pixelated',
              cursor: onAttack ? 'pointer' : 'default',
              transition: isDamaged || isDeathAnimationActive ? 'none' : 'all 0.3s ease',
              transform: isDeathAnimationActive 
                ? 'scale(1.2) rotate(360deg)' 
                : 'scale(1)',
              filter: isDeathAnimationActive
                ? 'brightness(1.8) contrast(1.5) saturate(2) hue-rotate(0deg) drop-shadow(0 0 15px #ff0000)'
                : isDamaged ? 'brightness(1.5) contrast(1.2)' : 'none',
              opacity: isDeathAnimationActive ? 0 : 1,
              animation: isDeathAnimationActive 
                ? 'boss-death-sequence 3s ease-out forwards, boss-death-flicker 0.2s linear infinite' 
                : 'none'
            }}
            onClick={handleBossClick}
            onError={() => {
              console.error(`Failed to load boss image: ${boss.sprite}`);
              setImageError(true);
            }}
          />
        )}
        
        {/* Fallback if image fails to load */}
        {imageError && (
          <div 
            className="absolute inset-0 flex items-center justify-center bg-gray-800 border-2 border-red-500 rounded"
            style={{ cursor: onAttack ? 'pointer' : 'default' }}
            onClick={handleBossClick}
          >
            <div className="text-center text-white">
              <div className="text-4xl mb-2">👾</div>
              <div className="text-sm">{boss.name}</div>
            </div>
          </div>
        )}
        
        {/* Damage phase indicator */}
        {boss.phase > 1 && (
          <div
            className="absolute inset-0 border-4 border-orange-500 rounded-lg pointer-events-none"
            style={{
              animation: 'glow 8s infinite alternate',
              boxShadow: '0 0 20px rgba(255, 102, 0, 0.6)'
            }}
          />
        )}
      </div>
    );
  };

  const bossType = bossTypeFromSprite(boss.sprite);
  // The server's name adds the ticket and player counts, which wrap to 4-5 lines on a phone.
  const title = isMobile && bossType ? BOSS_NAMES[bossType] : boss.name;

  if (fullscreen) {
    const introText = bossType && BOSS_INTRO_TEXT[bossType];
    return (
      <>
        {renderBossSprite()}
        
        {/* Fullscreen UI Overlay */}
        <div ref={cardRef} className="fixed top-4 left-1/2 transform -translate-x-1/2 z-20">
          <div className="text-center bg-black bg-opacity-70 rounded-lg p-4 border-2 border-gray-600">
            <h2 className="text-2xl font-bold retro-text-glow mb-2">
              {title}
            </h2>
            {/* The intro card closes too soon for some screen readers, so its text stays here. */}
            {introText && <p className="sr-only">{introText}</p>}
            <BossStatusRow boss={boss} />
            
            {/* Health Bar */}
            <div className="flex items-center justify-center gap-2">
              <div style={{ width: '300px' }} data-hint-target="boss-health">
                <HealthBar
                  value={boss.currentHealth}
                  max={boss.maxHealth}
                  showValue={true}
                  size="lg"
                  label={`${boss.name} HP`}
                  animated={true}
                  className="mx-auto"
                />
              </div>
              <SlowedChip />
            </div>

            {onAttack && (
              <div className="text-center mt-3">
                <p className="text-xs text-gray-300">
                  Hit Tab for controls
                </p>
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="relative">
      {/* Boss Name and Phase */}
      {/* mb-1: the 32px status row is 12px taller than the text line it replaced. */}
      <div className="text-center mb-1">
        <h2 className="text-2xl font-bold retro-text-glow mb-2">
          {title}
        </h2>
        <BossStatusRow boss={boss} />
      </div>

      {/* Boss Sprite */}
      <div className="flex justify-center mb-4 relative">
        {renderBossSprite()}
      </div>

      {/* Health Bar */}
      <div className="flex items-center justify-center gap-2">
        <div style={{ width: '300px' }} data-hint-target="boss-health">
          <HealthBar
            value={boss.currentHealth}
            max={boss.maxHealth}
            showValue={true}
            size="lg"
            label={`${boss.name} HP`}
            animated={true}
            className="mx-auto"
          />
        </div>
        <SlowedChip />
      </div>

      {onAttack && (
        <div className="text-center mt-4">
          <p className="text-sm text-gray-400">
            Click the boss to attack while waiting for team scores!
          </p>
        </div>
      )}
    </div>
  );
}
