import { render, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState, BOSS_EFFECT_KEY } from '@/lib/stores/useGameState';
import { useQuality } from '@/lib/settings/qualitySettings';
import { BossDisplay } from './BossDisplay';
import { BOSS_INTRO_TEXT, BOSS_NAMES } from '@shared/bossCopy';
import { BOSS_SPRITES } from '@shared/bossTypes';

const audio = vi.hoisted(() => ({ playExplosion: vi.fn(), fadeOutBossMusicSlowly: vi.fn() }));
vi.mock('@/lib/stores/useAudio', () => ({ useAudio: () => audio }));
const motionPrefs = vi.hoisted(() => ({ reduced: false }));
vi.mock('framer-motion', async importOriginal => ({
  ...(await importOriginal<object>()),
  useReducedMotion: () => motionPrefs.reduced,
}));
vi.mock('./ExplosionAnimation', () => ({ ExplosionAnimation: () => null }));

const boss = {
  id: 'b1',
  name: 'Bug Hydra',
  sprite: 'bug-hydra.png',
  currentHealth: 500,
  maxHealth: 1000,
  phase: 1,
  maxPhases: 3,
  defeated: false,
} as any;

function slow(remainingMs: number) {
  const now = Date.now();
  return {
    effectType: 'attack_slow',
    value: 0.5,
    durationMs: 10000,
    startedAt: now - (10000 - remainingMs),
    expiresAt: now + remainingMs,
  } as any;
}

describe.each([
  ['fullscreen', true],
  ['non-fullscreen', false],
])('BossDisplay (%s)', (_name, fullscreen) => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGameState.setState({ bossCrit: null, activeEffects: {}, attackAnimations: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows CRIT! popup when bossCrit arrives, then clears', () => {
    const { queryByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    expect(queryByText(/CRIT!/)).toBeNull();
    act(() => {
      useGameState.setState({ bossCrit: { id: 'crit-1', amount: 40 } });
    });
    expect(queryByText('CRIT! 40')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1300);
    });
    expect(queryByText(/CRIT!/)).toBeNull();
  });

  it('replays on a new id but not for a crit present at mount', () => {
    useGameState.setState({ bossCrit: { id: 'old', amount: 10 } });
    const { queryByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    expect(queryByText(/CRIT!/)).toBeNull();
    act(() => {
      useGameState.setState({ bossCrit: { id: 'new', amount: 25 } });
    });
    expect(queryByText('CRIT! 25')).toBeTruthy();
  });

  it('shows the Slowed chip with seconds and hides it after expiry', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [slow(6000)] } });
    const { getByTestId, queryByTestId } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    const chip = getByTestId('boss-slowed-chip');
    expect(chip.textContent).toMatch(/Slowed/);
    expect(chip.textContent).toContain('6s');
    act(() => {
      vi.advanceTimersByTime(6500);
    });
    expect(queryByTestId('boss-slowed-chip')).toBeNull();
  });

  it('announces the slow once, not every second', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [slow(6000)] } });
    const { getByTestId, getByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    expect(getByTestId('boss-slowed-chip').getAttribute('role')).toBe('img');
    // Found by its words: the Exposed chip has a live region of its own.
    const live = getByText('Boss slowed for 10 seconds');
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live?.textContent).toBe('Boss slowed for 10 seconds');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(live?.textContent).toBe('Boss slowed for 10 seconds');
    act(() => {
      vi.advanceTimersByTime(4500);
    });
    expect(live?.textContent).toBe('');
  });

  it('floats your own server-confirmed hit with its real damage', () => {
    const { queryByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    act(() => {
      useGameState.setState({
        attackAnimations: [
          { id: 'h1', playerId: 'p1', damage: 37, timestamp: Date.now(), x: 0, y: 10, kind: 'boss_hit' },
        ],
      });
    });
    expect(queryByText('-37')).toBeTruthy();
  });

  it('ignores the boss hitting players (no boss_hit kind)', () => {
    const { queryByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    act(() => {
      useGameState.setState({
        attackAnimations: [{ id: 'b1', playerId: 'boss', damage: 3, timestamp: Date.now(), x: 50, y: 50 }],
      });
    });
    expect(queryByText('-3')).toBeNull();
  });

  it('does not number a crit hit twice (the CRIT! popup shows it)', () => {
    const { queryByText } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    act(() => {
      useGameState.setState({
        attackAnimations: [
          { id: 'h2', playerId: 'p1', damage: 48, timestamp: Date.now(), x: 0, y: 0, kind: 'boss_hit', isCrit: true },
        ],
      });
    });
    expect(queryByText('-48')).toBeNull();
  });

  it('shows the warning in the status row, with Slowed still beside the HP bar', () => {
    useGameState.setState({
      activeEffects: { [BOSS_EFFECT_KEY]: [slow(6000)] },
      specialWarning: {
        id: 'w1',
        kind: 'phase_out',
        targetIds: [],
        percent: 0,
        effectDurationMs: 3000,
        bossType: 'bug-hydra',
      },
    });
    const { getByTestId } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    expect(getByTestId('boss-status-row').textContent).toContain('About to phase out');
    expect(getByTestId('boss-status-row').classList.contains('h-8')).toBe(true);
    expect(getByTestId('boss-slowed-chip')).toBeTruthy();
    act(() => useGameState.setState({ specialWarning: null }));
  });

  it('shows no chip without attack_slow', () => {
    const { queryByTestId } = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    expect(queryByTestId('boss-slowed-chip')).toBeNull();
  });
});

function exposed(remainingMs: number) {
  const now = Date.now();
  return {
    effectType: 'exposed',
    value: 25,
    durationMs: 8000,
    startedAt: now - (8000 - remainingMs),
    expiresAt: now + remainingMs,
  } as any;
}

describe.each([
  ['fullscreen', true],
  ['non-fullscreen', false],
])('BossDisplay exposed (%s)', (_name, fullscreen) => {
  const SPOKEN = 'Boss exposed for 8 seconds. It takes 25% more damage.';

  beforeEach(() => {
    vi.useFakeTimers();
    useGameState.setState({ bossCrit: null, activeEffects: {}, attackAnimations: [], specialWarning: null });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const view = () => {
    const utils = render(<BossDisplay boss={boss} fullscreen={fullscreen} />);
    const bar = () => utils.baseElement.querySelector<HTMLElement>('[data-hint-target="boss-health"]')!;
    return { ...utils, bar };
  };
  const setEffects = (effects: object[]) =>
    act(() => useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: effects as any } }));

  it('shows the chip with its seconds and accessible name, until the window closes', () => {
    const { getByTestId, queryByTestId } = view();
    setEffects([exposed(6000)]);
    const chip = getByTestId('boss-exposed-chip');
    expect(chip.textContent).toBe('\u{1F50D} Exposed 6s');
    expect(chip.getAttribute('role')).toBe('img');
    expect(chip.getAttribute('aria-label')).toBe('Boss exposed, takes 25% more damage, 6s left');
    expect(chip.className).toContain('border-[#2DD4BF]');
    expect(chip.className).toContain('text-[#CCFBF1]');
    expect(chip.closest('[aria-live]')).toBeNull();
    act(() => void vi.advanceTimersByTime(6500));
    expect(queryByTestId('boss-exposed-chip')).toBeNull();
  });

  it('stacks Exposed above Slowed in an absolute column beside the bar', () => {
    const { getByTestId, bar } = view();
    setEffects([slow(6000), exposed(6000)]);
    const column = getByTestId('boss-effect-chips');
    expect([...column.querySelectorAll('[role="img"]')].map(c => c.getAttribute('data-testid'))).toEqual([
      'boss-exposed-chip',
      'boss-slowed-chip',
    ]);
    for (const name of ['absolute', 'left-full', 'h-7', 'gap-1', 'justify-center']) {
      expect(column.classList.contains(name)).toBe(true);
    }
    // Beside the bar's wrapper, not in it: the outline goes around the bar alone.
    expect(column.parentElement).toBe(bar().parentElement);
    expect(bar().parentElement!.classList.contains('relative')).toBe(true);
  });

  it('outlines the HP bar in teal only while exposed', () => {
    const { bar } = view();
    expect(bar().style.outline).toBe('');
    setEffects([slow(6000)]);
    expect(bar().style.outline).toBe('');
    setEffects([exposed(6000)]);
    for (const part of ['2px', 'solid', '#2DD4BF']) expect(bar().style.outline).toContain(part);
    expect(bar().style.outlineOffset).toBe('1px');
    act(() => void vi.advanceTimersByTime(6500));
    expect(bar().style.outline).toBe('');
  });

  it('speaks the start once, without the seconds left', () => {
    const { getAllByText, queryByText } = view();
    setEffects([exposed(8000)]);
    const [live, ...others] = getAllByText(SPOKEN);
    expect(others).toHaveLength(0);
    expect(live.getAttribute('aria-live')).toBe('polite');
    act(() => void vi.advanceTimersByTime(3000));
    expect(live.textContent).toBe(SPOKEN);
    act(() => void vi.advanceTimersByTime(5500));
    expect(queryByText(SPOKEN)).toBeNull();
  });

  it('shows neither cue on a defeated boss', () => {
    useGameState.setState({ currentLobby: { id: 'L1', boss: { ...boss, defeated: true } } as any });
    const { queryByTestId, queryByText, bar } = view();
    setEffects([exposed(6000)]);
    expect(queryByTestId('boss-exposed-chip')).toBeNull();
    expect(queryByText(SPOKEN)).toBeNull();
    expect(bar().style.outline).toBe('');
    act(() => useGameState.setState({ currentLobby: null }));
  });
});

describe.each([
  ['fullscreen', true],
  ['non-fullscreen', false],
])('BossDisplay title (%s)', (_name, fullscreen) => {
  // Phones draw PhoneBossArea, which names the boss alone; this card keeps the counts.
  const long = 'Meeting Lich of 3 Challenges (2 Warriors)';
  const lich = { ...boss, name: long, sprite: BOSS_SPRITES['meeting-lich'] };

  it('is the sent name, with its ticket and player counts', () => {
    const view = render(<BossDisplay boss={lich} fullscreen={fullscreen} />);
    expect(view.container.querySelector('h2')!.textContent).toBe(long);
  });
});

describe('boss card bottom variable', () => {
  const VAR = '--boss-card-bottom';
  let bottom = 211;
  let rectSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    bottom = 211;
    useGameState.setState({ bossCrit: null, activeEffects: {}, attackAnimations: [] });
    rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ bottom, top: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect,
    );
  });
  afterEach(() => {
    rectSpy.mockRestore();
    vi.unstubAllGlobals();
    document.documentElement.style.removeProperty(VAR);
  });

  it('publishes the fullscreen card bottom and clears it on unmount', () => {
    const { unmount } = render(<BossDisplay boss={boss} fullscreen />);
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('211px');
    unmount();
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('');
  });

  it('republishes when the card resizes', () => {
    let cb: (() => void) | null = null;
    class FakeRO {
      constructor(c: () => void) {
        cb = c;
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', FakeRO);
    render(<BossDisplay boss={boss} fullscreen />);
    bottom = 243;
    act(() => {
      cb?.();
    });
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('243px');
  });

  it('never sets the variable for the non-fullscreen view', () => {
    render(<BossDisplay boss={boss} />);
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('');
  });

  it('still publishes once without ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    expect(() => render(<BossDisplay boss={boss} fullscreen />)).not.toThrow();
    expect(document.documentElement.style.getPropertyValue(VAR)).toBe('211px');
  });
});

function phasedOut(remainingMs = 3000) {
  const now = Date.now();
  return {
    effectType: 'phased_out',
    value: 0,
    durationMs: 3000,
    startedAt: now - (3000 - remainingMs),
    expiresAt: now + remainingMs,
  } as any;
}

const phaseWarning = {
  id: 'w1',
  kind: 'phase_out' as const,
  targetIds: [],
  percent: 0,
  effectDurationMs: 3000,
  bossType: 'bug-hydra',
};

const miss = (id: string) => ({
  id,
  playerId: 'p1',
  damage: 0,
  timestamp: Date.now(),
  x: 0,
  y: 10,
  kind: 'boss_miss' as const,
});

describe.each([
  ['fullscreen', true],
  ['non-fullscreen', false],
])('BossDisplay phase-out (%s)', (_name, fullscreen) => {
  const originalAnimations = useQuality.getState().animations;

  beforeEach(() => {
    vi.useFakeTimers();
    motionPrefs.reduced = false;
    audio.playExplosion.mockClear();
    useGameState.setState({ bossCrit: null, activeEffects: {}, attackAnimations: [], specialWarning: null });
  });
  afterEach(() => {
    vi.useRealTimers();
    useQuality.setState({ animations: originalAnimations });
  });

  const view = (over: object = {}, onAttack?: () => void) => {
    const utils = render(
      <BossDisplay boss={{ ...boss, ...over }} fullscreen={fullscreen} onAttack={onAttack} />,
    );
    const wrapper = () => utils.getByTestId('boss-phase-wrapper');
    const sprite = () => utils.getByAltText('Bug Hydra') as HTMLImageElement;
    return { ...utils, wrapper, sprite };
  };
  const setEffects = (effects: object[]) =>
    act(() => useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: effects as any } }));

  it('wraps only the sprite, solid by default', () => {
    const { wrapper, sprite } = view();
    expect(sprite().parentElement).toBe(wrapper());
    expect(wrapper().getAttribute('data-phase-state')).toBe('solid');
    expect(wrapper().style.opacity).toBe('1');
    expect(wrapper().querySelector('[data-hint-target]')).toBeNull();
  });

  it('fades to 0.35 while phased out and returns at expiry', () => {
    const { wrapper } = view();
    setEffects([phasedOut()]);
    expect(wrapper().getAttribute('data-phase-state')).toBe('out');
    expect(wrapper().style.opacity).toBe('0.35');
    expect(wrapper().style.transition).toContain('200ms');
    act(() => void vi.advanceTimersByTime(3000));
    expect(wrapper().getAttribute('data-phase-state')).toBe('solid');
    expect(wrapper().style.opacity).toBe('1');
  });

  it('snaps back in 120 ms when the effect is broken early', () => {
    const { wrapper } = view();
    setEffects([phasedOut()]);
    act(() => void vi.advanceTimersByTime(1000));
    setEffects([]);
    expect(wrapper().style.opacity).toBe('1');
    expect(wrapper().style.transition).toContain('120ms');
  });

  it('takes 200 ms to return when the effect ends on time', () => {
    const { wrapper } = view();
    setEffects([phasedOut()]);
    act(() => void vi.advanceTimersByTime(2900));
    setEffects([]);
    expect(wrapper().style.transition).toContain('200ms');
  });

  it('is solid once defeated, even with a live phased_out effect', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [phasedOut()] } });
    const { wrapper } = view({ defeated: true, currentHealth: 0 });
    expect(wrapper().getAttribute('data-phase-state')).toBe('solid');
    expect(wrapper().style.opacity).toBe('1');
  });

  it('jitters during the warning and glitches for 500 ms at the start', () => {
    const { wrapper } = view();
    act(() => useGameState.setState({ specialWarning: phaseWarning }));
    expect(wrapper().getAttribute('data-phase-state')).toBe('warning');
    expect(wrapper().classList.contains('boss-phase-jitter')).toBe(true);
    expect(wrapper().style.opacity).toBe('1');

    act(() => useGameState.setState({ specialWarning: null }));
    setEffects([phasedOut()]);
    expect(wrapper().classList.contains('boss-phase-jitter')).toBe(false);
    expect(wrapper().classList.contains('boss-phase-glitch')).toBe(true);
    expect(wrapper().querySelectorAll('.boss-glitch-slice')).toHaveLength(2);
    act(() => void vi.advanceTimersByTime(500));
    expect(wrapper().classList.contains('boss-phase-glitch')).toBe(false);
    expect(wrapper().querySelectorAll('.boss-glitch-slice')).toHaveLength(0);
    expect(wrapper().style.opacity).toBe('0.35');
  });

  it('does not glitch when the phase-out is already under way', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [phasedOut(1500)] } });
    const { wrapper } = view();
    expect(wrapper().classList.contains('boss-phase-glitch')).toBe(false);
  });

  it.each([
    ['the operating system setting', () => (motionPrefs.reduced = true)],
    ['the game Animations setting', () => useQuality.setState({ animations: 'reduced' })],
  ])('keeps only the fade with reduced animations from %s', (_label, reduce) => {
    reduce();
    const { wrapper } = view();
    act(() => useGameState.setState({ specialWarning: phaseWarning }));
    expect(wrapper().classList.contains('boss-phase-jitter')).toBe(false);
    act(() => useGameState.setState({ specialWarning: null }));
    setEffects([phasedOut()]);
    expect(wrapper().classList.contains('boss-phase-glitch')).toBe(false);
    expect(wrapper().querySelectorAll('.boss-glitch-slice')).toHaveLength(0);
    expect(wrapper().style.opacity).toBe('0.35');
  });

  it('shows MISS with no flash or explosion, keeping the newest 3', () => {
    const { queryAllByText, sprite } = view();
    act(() => useGameState.setState({ attackAnimations: [miss('m1'), miss('m2'), miss('m3'), miss('m4')] }));
    expect(queryAllByText('MISS')).toHaveLength(3);
    expect(sprite().classList.contains('boss-damaged')).toBe(false);
    expect(audio.playExplosion).not.toHaveBeenCalled();
  });

  it('still attacks on click while phased out, without flashing', () => {
    useGameState.setState({ activeEffects: { [BOSS_EFFECT_KEY]: [phasedOut()] } });
    const onAttack = vi.fn();
    const { sprite } = view({}, onAttack);
    expect(sprite().style.cursor).toBe('pointer');
    fireEvent.click(sprite());
    expect(onAttack).toHaveBeenCalledTimes(1);
    expect(sprite().classList.contains('boss-damaged')).toBe(false);
  });

  it('leaves no timers behind when unmounted mid-glitch', () => {
    const { unmount } = view();
    setEffects([phasedOut()]);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('BossDisplay intro text for screen readers', () => {
  beforeEach(() => {
    useGameState.setState({ bossCrit: null, activeEffects: {}, attackAnimations: [] });
  });

  it.each(['heisenbug', 'meeting-lich'] as const)('holds %s\'s text in the boss card', type => {
    const { getByText } = render(
      <BossDisplay boss={{ ...boss, name: BOSS_NAMES[type], sprite: BOSS_SPRITES[type] }} fullscreen />,
    );
    const text = getByText(BOSS_INTRO_TEXT[type]!);
    expect(text.className).toContain('sr-only');
    expect(text.parentElement!.textContent).toContain(BOSS_NAMES[type]);
  });

  it.each([
    'bug-hydra',
    'sprint-demon',
    'deadline-dragon',
    'tech-debt-golem',
    'scope-creep-beast',
  ] as const)('adds nothing for %s', type => {
    const { container } = render(<BossDisplay boss={{ ...boss, sprite: BOSS_SPRITES[type] }} fullscreen />);
    expect(container.querySelector('p.sr-only')).toBeNull();
  });
});

describe('BossDisplay sprite placement', () => {
  it.each(Object.keys(BOSS_SPRITES) as (keyof typeof BOSS_SPRITES)[])('moves only Meeting Lich below the card: %s', type => {
    const { container } = render(<BossDisplay boss={{ ...boss, sprite: BOSS_SPRITES[type] }} fullscreen />);
    expect(container.querySelectorAll('.boss-below-card')).toHaveLength(type === 'meeting-lich' ? 1 : 0);
  });
});

describe('BossDisplay popup placement', () => {
  it.each([
    ['at the top when the sprite starts above the screen', -12, 400, 380, '80px', 80],
    ['at the middle of the boss', 160, 400, 240, '360px', 360],
    ['lower when the card is tall', 160, 400, 300, '420px', 380],
    ['at the top when the card covers the boss', 0, 375, 242, '80px', 80],
  ])('starts MISS %s', (_label, spriteTop, spriteHeight, cardBottom, layerTop, missTop) => {
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const isCard = this.querySelector('[role="progressbar"]') !== null;
      const [top, height] = isCard ? [0, cardBottom] : [spriteTop, spriteHeight];
      return { left: 100, top, width: 400, height, bottom: top + height } as DOMRect;
    });
    render(<BossDisplay boss={boss} fullscreen />);

    act(() => useGameState.setState({ attackAnimations: [miss('m1')] }));

    const layer = document.querySelector<HTMLElement>('[data-testid="boss-popup-layer"]')!;
    expect(layer.style.top).toBe(layerTop);
    const misses = layer.querySelector<HTMLElement>('[data-testid="boss-miss-popups"]')!;
    expect(misses.textContent).toBe('MISS');
    expect(parseFloat(layer.style.top) + parseFloat(misses.style.top)).toBe(missTop);
    rect.mockRestore();
    act(() => useGameState.setState({ attackAnimations: [] }));
  });

  it.each([
    ['the whole boss with the voting panel closed', 0, '300px'],
    ['the part in view with the voting panel open', 200, '200px'],
  ])('centres the numbers on %s', (_label, panelWidth, layerLeft) => {
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('battle-sidebar')) return { left: 300, width: panelWidth } as DOMRect;
      return { left: 100, right: 500, top: 160, width: 400, height: 400, bottom: 560 } as DOMRect;
    });
    render(<><BossDisplay boss={boss} fullscreen /><div className="battle-sidebar" /></>);

    act(() => useGameState.setState({ attackAnimations: [miss('m1')] }));

    expect(document.querySelector<HTMLElement>('[data-testid="boss-popup-layer"]')!.style.left).toBe(layerLeft);
    rect.mockRestore();
    act(() => useGameState.setState({ attackAnimations: [] }));
  });
});
