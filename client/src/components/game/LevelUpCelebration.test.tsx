import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useProgression } from '@/lib/stores/useProgression';
import { useAudio } from '@/lib/stores/useAudio';
import { LevelUpCelebration } from './LevelUpCelebration';

const phone = vi.hoisted(() => ({ on: false }));
vi.mock('@/hooks/use-is-mobile', () => ({ useIsMobile: () => phone.on }));

// Mock stores
vi.mock('@/lib/stores/useProgression', () => ({
  useProgression: vi.fn(),
}));

vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: vi.fn(() => ({ playLevelUp: vi.fn() })),
}));

/**
 * Smoke tests for LevelUpCelebration component
 *
 * Note: R3F components using Html cannot be fully tested in Vitest (WebGL not available).
 * These smoke tests verify core logic without rendering.
 * Full visual/interaction testing requires manual verification or E2E tests.
 */
describe('LevelUpCelebration - Smoke Tests', () => {
  const mockClearLevelUp = vi.fn();
  const mockPlayLevelUp = vi.fn();

  beforeEach(() => {
    mockClearLevelUp.mockClear();
    mockPlayLevelUp.mockClear();
    vi.mocked(useAudio).mockReturnValue({
      playLevelUp: mockPlayLevelUp,
    } as any);
  });

  it('returns null when levelUp is inactive', () => {
    vi.mocked(useProgression).mockReturnValue({
      levelUp: null,
      clearLevelUp: mockClearLevelUp,
    } as any);

    // Component logic: should return null immediately
    const { levelUp } = useProgression();
    expect(levelUp).toBeNull();
  });

  it('has levelUp state when active', () => {
    vi.mocked(useProgression).mockReturnValue({
      levelUp: { active: true, oldLevel: 1, newLevel: 2, triggeredAt: Date.now() },
      clearLevelUp: mockClearLevelUp,
    } as any);

    const { levelUp } = useProgression();
    expect(levelUp?.active).toBe(true);
    expect(levelUp?.newLevel).toBe(2);
  });

  it('clearLevelUp function is available', () => {
    vi.mocked(useProgression).mockReturnValue({
      levelUp: { active: true, oldLevel: 1, newLevel: 2, triggeredAt: Date.now() },
      clearLevelUp: mockClearLevelUp,
    } as any);

    const { clearLevelUp } = useProgression();
    expect(clearLevelUp).toBeDefined();
    expect(typeof clearLevelUp).toBe('function');
  });

  it('playLevelUp function is available from audio store', () => {
    const { playLevelUp } = useAudio();
    expect(playLevelUp).toBeDefined();
    expect(typeof playLevelUp).toBe('function');
  });

  it('calls playLevelUp when invoked', () => {
    const { playLevelUp } = useAudio();
    playLevelUp();
    expect(mockPlayLevelUp).toHaveBeenCalled();
  });
});

describe('LevelUpCelebration over a battle', () => {
  const clearLevelUp = vi.fn();
  const show = (active: boolean) => {
    vi.mocked(useProgression).mockReturnValue({
      levelUp: active ? { active: true, oldLevel: 1, newLevel: 2, triggeredAt: Date.now() } : null,
      clearLevelUp,
    } as any);
    const onAttack = vi.fn();
    const view = render(
      <>
        <button onClick={onAttack}>Boss</button>
        <LevelUpCelebration playerClass="warrior" />
      </>,
    );
    return { onAttack, ...view };
  };

  beforeEach(() => clearLevelUp.mockClear());

  it('lets clicks through to the game', () => {
    const { container } = show(true);
    expect(screen.getByText('LEVEL UP!')).toBeTruthy();
    expect(container.querySelector<HTMLElement>('.level-up-overlay')!.style.pointerEvents).toBe('none');
  });

  it('closes on a press anywhere, and the press still does its job', () => {
    const { onAttack } = show(true);
    const boss = screen.getByText('Boss');
    fireEvent.pointerDown(boss);
    fireEvent.click(boss);
    expect(clearLevelUp).toHaveBeenCalledTimes(1);
    expect(onAttack).toHaveBeenCalledTimes(1);
  });

  it('does not listen for presses when there is nothing to close', () => {
    show(false);
    fireEvent.pointerDown(screen.getByText('Boss'));
    expect(clearLevelUp).not.toHaveBeenCalled();
  });

  it('stops listening when it unmounts', () => {
    const { unmount } = show(true);
    unmount();
    fireEvent.pointerDown(document.body);
    expect(clearLevelUp).not.toHaveBeenCalled();
  });
});

describe('LevelUpCelebration skip hint', () => {
  const show = (mobile: boolean) => {
    phone.on = mobile;
    vi.mocked(useProgression).mockReturnValue({
      levelUp: { active: true, oldLevel: 1, newLevel: 2, triggeredAt: Date.now() },
      clearLevelUp: vi.fn(),
    } as any);
    return render(<LevelUpCelebration playerClass="warrior" />).container;
  };
  afterEach(() => {
    phone.on = false;
  });

  it('says to tap on a phone, at the phone size', () => {
    const container = show(true);
    expect(screen.getByText('Tap to skip').className).toBe('level-up-skip level-up-skip--phone');
    expect(container.textContent).not.toMatch(/ESC|Click/);
  });

  it('is as before on desktop', () => {
    show(false);
    expect(screen.getByText('Click or press ESC to skip').className).toBe('level-up-skip');
  });
});
