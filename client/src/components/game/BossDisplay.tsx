import React, { useLayoutEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { FloatingDamage } from './FloatingDamage';
import { Boss } from '@/lib/gameTypes';
import { ExplosionAnimation } from './ExplosionAnimation';
import { HealthBar } from '@/components/ui/HealthBar';
import { LevelUpShade } from './LevelUp';
import { getBossImage, getLairBackground, hasHeadAtTop } from '@/lib/bossAssets';
import { BossStatusRow } from './BossStatusRow';
import { BOSS_INTRO_TEXT } from '@shared/bossCopy';
import { bossTypeFromSprite } from '@shared/bossTypes';
import { useBossEffects } from '@/lib/hooks/useBossEffects';
import { useBossEffect, BOSS_EFFECT_SPOKEN } from '@/lib/hooks/useBossEffectSeconds';
import { usePhaseLook } from '@/lib/hooks/usePhaseLook';

const CRIT_POPUP_MS = 1200;
/** Popups float up 80px, and on a short screen the sprite starts above the top edge. */
const POPUP_MIN_TOP = 80;
/** How far a popup rises (the floatUp keyframes in index.css). */
const POPUP_RISE = 80;
/** Room for MISS under its starting line: the random offset (up to 40px) and the text. */
const MISS_ROOM = 60;

/**
 * Where MISS starts: the middle of the boss, or lower when the boss card is tall, so it
 * rises clear of the HP bar. With no such spot on the boss (a short window, where
 * the card covers it) MISS starts at the top like the damage numbers.
 */
function missTop(sprite: DOMRect, cardBottom: number, top: number): number {
  const start = Math.max(sprite.top + sprite.height / 2, cardBottom + POPUP_RISE);
  return start + MISS_ROOM <= sprite.bottom ? start : top;
}
/** CRIT! starts this far above the other damage numbers. */
const CRIT_LIFT = 40;

/**
 * Where the damage numbers start: the top of the boss, or lower when the boss card covers
 * that, so they and CRIT! rise clear of the HP bar. In a short window there is no such
 * spot, and they start at the top.
 */
function damageTop(sprite: DOMRect, cardBottom: number): number {
  const start = Math.max(sprite.top, cardBottom + POPUP_RISE + CRIT_LIFT);
  return start + MISS_ROOM <= sprite.bottom ? Math.max(POPUP_MIN_TOP, start) : Math.max(POPUP_MIN_TOP, sprite.top);
}

/** The middle of the part of the boss that the open voting panel leaves in view. */
function visibleCenter(sprite: DOMRect): number {
  const panel = document.querySelector('.battle-sidebar')?.getBoundingClientRect();
  const right = panel && panel.width > 0 ? Math.min(sprite.right, panel.left) : sprite.right;
  return right > sprite.left ? (sprite.left + right) / 2 : sprite.left + sprite.width / 2;
}
const noop = () => {};

/** How each timed boss effect looks and is named (Phase 60 UI-SPEC, Surface 4). */
const BOSS_CHIPS = {
  attack_slow: {
    testId: 'boss-slowed-chip',
    glyph: '\u{1F40C}',
    word: 'Slowed',
    colors: 'border-indigo-300 text-indigo-100',
    name: (secs: number, _percent: number) => `Boss slowed, ${secs}s left`,
  },
  exposed: {
    testId: 'boss-exposed-chip',
    glyph: '\u{1F50D}',
    word: 'Exposed',
    colors: 'border-[#2DD4BF] text-[#CCFBF1]',
    name: (secs: number, percent: number) => `Boss exposed, takes ${percent}% more damage, ${secs}s left`,
  },
};

/** A "Slowed Ns" (Phase 54 D-13) or "Exposed Ns" chip while the boss effect is live. */
function BossEffectChip({ effectType }: { effectType: keyof typeof BOSS_CHIPS }) {
  const effect = useBossEffect(effectType);
  const chip = BOSS_CHIPS[effectType];
  return (
    <>
      {/* Announced once when the effect starts and once when it ends, not every second. */}
      <span className="sr-only" aria-live="polite">
        {effect ? BOSS_EFFECT_SPOKEN[effectType](Math.ceil(effect.durationMs / 1000), effect.value) : ''}
      </span>
      {effect && (
        <span
          data-testid={chip.testId}
          role="img"
          aria-label={chip.name(effect.secondsLeft, effect.value)}
          className={`inline-block shrink-0 whitespace-nowrap bg-black bg-opacity-70 border-2 rounded px-2 py-1 leading-4 [@media(max-height:500px)]:px-1 ${chip.colors}`}
          style={{ fontFamily: '"Press Start 2P", monospace', fontSize: '0.75rem' }}
        >
          {/* No room for the glyph left of the bar in a short, narrow window. */}
          <span className="[@media(max-height:500px)]:hidden">{chip.glyph} </span>
          {chip.word} {effect.secondsLeft}s
        </span>
      )}
    </>
  );
}

/**
 * The boss HP bar, outlined in teal while exposed, with the effect chips beside it.
 * The chips are out of the flow, so the bar and the card never move when one comes or goes.
 */
function BossHpBar({ boss }: { boss: Boss }) {
  const exposed = useBossEffect('exposed') !== null;
  return (
    <div className="flex items-center justify-center">
      <div className="relative" style={{ width: '300px' }}>
        <div
          data-hint-target="boss-health"
          style={exposed ? { outline: '2px solid #2DD4BF', outlineOffset: '1px' } : undefined}
        >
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
        {/* As high as the bar: two chips overflow it evenly above and below.
            In a short window the voting panel covers the right, so they go left. */}
        <div
          data-testid="boss-effect-chips"
          className="absolute left-full top-0 ml-2 h-7 flex flex-col items-start justify-center gap-1 [@media(max-height:500px)]:left-auto [@media(max-height:500px)]:right-full [@media(max-height:500px)]:ml-0 [@media(max-height:500px)]:mr-2 [@media(max-height:500px)]:items-end"
        >
          <BossEffectChip effectType="exposed" />
          <BossEffectChip effectType="attack_slow" />
        </div>
      </div>
    </div>
  );
}

/** CSS custom property on <html>: bottom edge (px) of the fullscreen boss card. */
export const BOSS_CARD_BOTTOM_VAR = '--boss-card-bottom';

interface BossDisplayProps {
  boss: Boss;
  onAttack?: () => void;
  fullscreen?: boolean;
}

export function BossDisplay({ boss, onAttack, fullscreen = false }: BossDisplayProps) {
  const [imageError, setImageError] = useState(false);
  const {
    isDamaged, flash, isDeathAnimationActive, isBossDead, activeCrit, clearCrit, hitNumbers, misses,
  } = useBossEffects(boss);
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
          startPosition={{ x: 0, y: -CRIT_LIFT }}
          duration={CRIT_POPUP_MS}
          onComplete={clearCrit}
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
            // White with a black outline: orange is lost on an orange or flashing boss.
            color: '#FFFFFF',
            textShadow: '2px 0 #000, -2px 0 #000, 0 2px #000, 0 -2px #000, 2px 2px #000, -2px -2px #000, 2px -2px #000, -2px 2px #000',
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
    const cardBottom = cardRef.current?.getBoundingClientRect().bottom ?? 0;
    const y = damageTop(rect, cardBottom);
    setAnchor({ x: visibleCenter(rect), y, missOffset: missTop(rect, cardBottom, y) - y });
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

  const phaseLook = usePhaseLook(isBossDead);

  const handleBossClick = () => {
    if (onAttack && !isBossDead) {
      onAttack();
      // A phased-out boss can't be hit, so it doesn't flash.
      if (phaseLook.state === 'out') return;
      flash();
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
          <LevelUpShade />
          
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
  if (fullscreen) {
    const introText = bossType && BOSS_INTRO_TEXT[bossType];
    return (
      <>
        {renderBossSprite()}
        
        {/* Fullscreen UI Overlay */}
        <div ref={cardRef} className="fixed top-4 left-1/2 transform -translate-x-1/2 z-20">
          <div className="text-center bg-black bg-opacity-70 rounded-lg p-4 border-2 border-gray-600">
            <h2 className="text-2xl font-bold retro-text-glow mb-2">
              {boss.name}
            </h2>
            {/* The intro card closes too soon for some screen readers, so its text stays here. */}
            {introText && <p className="sr-only">{introText}</p>}
            <BossStatusRow boss={boss} />
            
            {/* Health Bar */}
            <BossHpBar boss={boss} />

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
          {boss.name}
        </h2>
        <BossStatusRow boss={boss} />
      </div>

      {/* Boss Sprite */}
      <div className="flex justify-center mb-4 relative">
        {renderBossSprite()}
      </div>

      {/* Health Bar */}
      <BossHpBar boss={boss} />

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
