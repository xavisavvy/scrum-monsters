import { create } from 'zustand';

/**
 * Which boss intro card is open, and which this page load has already closed
 * (Phase 59 D-15). Outside the battle tree, so a remount can't reopen a card:
 * the server drops lobby.bossIntro without an event, and the client's copy
 * stays set after the hold.
 */
interface BossIntroState {
  openBossId: string | null;
  /** When the card opened (Date.now()), so leaving the page doesn't stop its clock. */
  openedAt: number;
  /** Sprite of the open card, or of the last one while it animates out. */
  sprite: string | null;
  dismissed: ReadonlySet<string>;
  open: (bossId: string, sprite: string) => void;
  /** Close the card for good. Defaults to the open one. */
  dismiss: (bossId?: string) => void;
}

export const useBossIntro = create<BossIntroState>()((set) => ({
  openBossId: null,
  openedAt: 0,
  sprite: null,
  dismissed: new Set<string>(),
  open: (bossId, sprite) => set((s) => (s.openBossId === bossId ? s : { openBossId: bossId, openedAt: Date.now(), sprite })),
  dismiss: (bossId) =>
    set((s) => {
      const id = bossId ?? s.openBossId;
      if (!id) return s;
      return {
        openBossId: s.openBossId === id ? null : s.openBossId,
        dismissed: new Set(s.dismissed).add(id),
      };
    }),
}));
