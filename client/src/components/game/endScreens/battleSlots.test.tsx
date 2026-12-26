import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameState } from '@/lib/stores/useGameState';
import { BOSS_NAMES, BOSS_VICTORY_LINES, pickVictoryLine } from '@shared/bossCopy';
import { BOSS_ASSETS } from '@/lib/bossAssets';
import { BOSS_SPRITES, type BossType } from '@shared/bossTypes';
import {
  BattleTicketArt,
  BattleTicketHeadline,
  BattleVictoryArt,
  BattleVictoryHeadline,
  BattleVictorySubhead,
  BattleReport,
  BattleDefeatArt,
  BattleDefeatHeadline,
  getDefeatImage,
} from './battleSlots';
import { VictoryScreen } from './VictoryScreen';

vi.mock('@/lib/stores/useWebSocket', () => ({
  useWebSocket: Object.assign(() => ({ emit: vi.fn() }), {
    setState: vi.fn(),
    getState: () => ({ socket: { connected: true } }),
  }),
}));
vi.mock('@/lib/stores/useAudio', () => ({
  useAudio: Object.assign(() => ({ playSuccess: vi.fn() }), {
    getState: () => ({ playButtonSelect: vi.fn() }),
  }),
}));
vi.mock('@/components/ui/MusicControls', () => ({ MusicControls: () => null }));
vi.mock('@/components/ui/CinematicBackground', () => ({ CinematicBackground: () => null }));

let reduced = false;
vi.mock('framer-motion', async (orig) => ({
  ...(await orig<any>()),
  useReducedMotion: () => reduced,
  motion: {
    button: ({ children }: any) => <button>{children}</button>,
    div: ({ children }: any) => <div>{children}</div>,
  },
}));

const phases: string[] = [];
vi.mock('@/lib/victoryImages', () => ({
  usePhaseVictoryImage: (phase?: string) => {
    phases.push(String(phase));
    return `/images/victory-${phase}.png`;
  },
}));

const summary = {
  totalVotes: 7,
  consensusCount: 3,
  averageVotingSpeedMs: 4000,
  totalDamageDealt: 123,
  bossesDefeated: 2,
  revives: 1,
  deaths: 1,
  itemsUsed: 4,
};

afterEach(() => {
  useGameState.setState({ currentPlayer: null, sessionSummaries: null } as any);
  phases.length = 0;
  reduced = false;
  useGameState.setState({ currentLobby: null } as any);
});

describe('battle ticket / victory slots', () => {
  it('BattleTicketArt shows a victory portrait when the boss is unknown', () => {
    render(<BattleTicketArt />);
    const img = screen.getByAltText('Boss defeated');
    expect(img.className).toContain('w-24 h-24');
    expect(img.getAttribute('src')).toBe('/images/victory-next_level.png');
    expect(phases).toContain('next_level');
  });

  it('BattleVictoryArt uses victory image', () => {
    render(<BattleVictoryArt />);
    const img = screen.getByAltText('Victory!');
    expect(img.className).toContain('w-32 h-32');
    expect(img.getAttribute('src')).toBe('/images/victory-victory.png');
  });

  it('BattleVictorySubhead', () => {
    render(<BattleVictorySubhead />);
    const p = screen.getByText('The team has defeated all bosses!');
    expect(p.tagName).toBe('P');
    expect(p.className).toContain('text-sm');
  });
});

/** The beaten boss comes from the completed ticket; lobby.boss is already the next one. */
function seedBeaten(bossSprite?: string, id = 't1') {
  useGameState.setState({
    currentLobby: {
      boss: { name: 'Bug Hydra', sprite: 'bug-hydra.png' },
      completedTickets: [
        { id: 't0', bossSprite: 'deadline-dragon.png' },
        { id, bossSprite },
      ],
    },
  } as any);
}

const linePattern = (line: string) => screen.getByRole('heading', { level: 2, name: line });

describe('victory line on Objective Complete (D-21)', () => {
  it('names the boss on the last completed ticket, not lobby.boss', () => {
    seedBeaten('sprint-demon.png');
    render(<BattleTicketHeadline />);
    expect(screen.getByText('Sprint Demon').className).toContain('text-xs leading-normal text-gray-400');
    expect(screen.queryByText('Bug Hydra')).toBeNull();
    const heading = screen.getByRole('heading', { level: 2 });
    expect(BOSS_VICTORY_LINES['sprint-demon']).toContain(heading.textContent);
    linePattern(pickVictoryLine('sprint-demon', 't1'));
  });

  it('styles the line per the UI spec', () => {
    seedBeaten('sprint-demon.png');
    render(<BattleTicketHeadline />);
    const classes = screen.getByRole('heading', { level: 2 }).className.split(' ');
    expect(classes).toEqual(
      expect.arrayContaining([
        'text-sm',
        'leading-normal',
        'sm:text-xl',
        'sm:leading-[1.4]',
        '[@media(max-height:500px)]:text-sm',
        '[@media(max-height:500px)]:leading-normal',
        'font-bold',
        'text-green-400',
        'text-center',
        'text-balance',
        '[overflow-wrap:anywhere]',
      ]),
    );
  });

  it('gives the same ticket ID the same line after a re-render and a fresh mount', () => {
    const line = pickVictoryLine('sprint-demon', 'ticket-42');
    seedBeaten('sprint-demon.png', 'ticket-42');
    const { rerender, unmount } = render(<BattleTicketHeadline />);
    linePattern(line);
    rerender(<BattleTicketHeadline />);
    linePattern(line);
    unmount();
    render(<BattleTicketHeadline />);
    linePattern(line);
  });

  it.each([undefined, 'unknown.png', '__proto__'])(
    'reads "Boss defeated" with no name when bossSprite is %s',
    (sprite) => {
      seedBeaten(sprite);
      const { container } = render(<BattleTicketHeadline />);
      expect(screen.getByRole('heading', { level: 2, name: 'Boss defeated' })).toBeTruthy();
      expect(container.textContent).toBe('Boss defeated');
    },
  );

  it('falls back without any completed ticket', () => {
    render(<BattleTicketHeadline />);
    expect(screen.getByRole('heading', { level: 2, name: 'Boss defeated' })).toBeTruthy();
  });

  it.each(Object.keys(BOSS_SPRITES) as BossType[])('pictures the beaten boss: %s', (type) => {
    seedBeaten(BOSS_SPRITES[type]);
    render(<BattleTicketArt />);
    const img = screen.getByAltText(`${BOSS_NAMES[type]} defeated`);
    expect(img.getAttribute('src')).toBe(BOSS_ASSETS[type].image);
  });

  it('shows a victory portrait when the boss picture fails to load', () => {
    seedBeaten('sprint-demon.png');
    render(<BattleTicketArt />);
    fireEvent.error(screen.getByAltText('Sprint Demon defeated'));
    const img = screen.getByAltText('Sprint Demon defeated');
    expect(img.getAttribute('src')).toBe('/images/victory-next_level.png');
  });
});

describe('victory line on the Victory screen (D-21)', () => {
  it('shows the last boss and the line its ticket has on Objective Complete', () => {
    seedBeaten('sprint-demon.png', 'ticket-42');
    const ticket = render(<BattleTicketHeadline />);
    const line = screen.getByRole('heading', { level: 2 }).textContent!;
    ticket.unmount();
    render(<BattleVictoryHeadline />);
    expect(screen.getByText('Sprint Demon')).toBeTruthy();
    expect(screen.getByText(line).tagName).toBe('P');
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('sits under "All Objectives Complete!" with the subhead still there', () => {
    seedBeaten('sprint-demon.png', 'ticket-42');
    useGameState.setState({
      currentLobby: { ...useGameState.getState().currentLobby, tickets: [] } as any,
    });
    render(
      <MemoryRouter>
        <VictoryScreen headline={<BattleVictoryHeadline />} subhead={<BattleVictorySubhead />} />
      </MemoryRouter>,
    );
    const ordered = [
      screen.getByRole('heading', { level: 2, name: 'All Objectives Complete!' }),
      screen.getByText('Sprint Demon'),
      screen.getByText(pickVictoryLine('sprint-demon', 'ticket-42')),
      screen.getByText('The team has defeated all bosses!'),
    ];
    for (let i = 1; i < ordered.length; i++) {
      expect(
        ordered[i - 1].compareDocumentPosition(ordered[i]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it.each([undefined, 'unknown.png', '__proto__'])('renders nothing when bossSprite is %s', (sprite) => {
    seedBeaten(sprite);
    const { container } = render(<BattleVictoryHeadline />);
    expect(container.innerHTML).toBe('');
  });
});

describe('BattleReport', () => {
  it('renders the stats card from the store', () => {
    useGameState.setState({
      currentPlayer: { id: 'p1' },
      sessionSummaries: { p1: summary },
    } as any);
    render(<BattleReport title="Battle Report" />);
    expect(screen.getByText('Battle Report')).toBeTruthy();
  });

  it('renders nothing when summaries are null', () => {
    useGameState.setState({ currentPlayer: { id: 'p1' }, sessionSummaries: null } as any);
    const { container } = render(<BattleReport title="Battle Report" />);
    expect(container.innerHTML).toBe('');
  });

  it('renders nothing when there is no current player', () => {
    useGameState.setState({ currentPlayer: null, sessionSummaries: { p1: summary } } as any);
    const { container } = render(<BattleReport title="Battle Report" />);
    expect(container.innerHTML).toBe('');
  });
});

describe('defeat slots', () => {
  it('getDefeatImage maps and falls back', () => {
    expect(getDefeatImage('bug-hydra.png')).toBe('/images/bosses/bug-hydra.png');
    expect(getDefeatImage('unknown.png')).toBe('/images/defeat.png');
    expect(getDefeatImage(undefined)).toBe('/images/defeat.png');
    expect(getDefeatImage('constructor')).toBe('/images/defeat.png');
  });

  it('BattleDefeatArt uses boss sprite and pulses unless reduced motion', () => {
    useGameState.setState({ currentLobby: { boss: { name: 'Bug Hydra', sprite: 'bug-hydra.png' } } } as any);
    const { unmount } = render(<BattleDefeatArt />);
    const img = screen.getByAltText('Boss');
    expect(img.getAttribute('src')).toBe('/images/bosses/bug-hydra.png');
    expect(img.className).toContain('w-64 h-64');
    expect(img.className).toContain('animate-pulse');
    unmount();
    reduced = true;
    render(<BattleDefeatArt />);
    expect(screen.getByAltText('Boss').className).not.toContain('animate-pulse');
  });

  it('BattleDefeatHeadline copy', () => {
    useGameState.setState({ currentLobby: { boss: { name: 'Bug Hydra', sprite: 'x' } } } as any);
    render(<BattleDefeatHeadline />);
    expect(screen.getByRole('heading', { level: 2 }).className).toContain(
      'text-5xl font-bold retro-text-glow text-red-500 uppercase tracking-wider',
    );
    expect(screen.getByText('💀 Total Party Kill 💀')).toBeTruthy();
    expect(screen.getByText('All Team Members Down!').className).toContain('text-2xl font-bold text-red-400');
    expect(screen.getByText('Bug Hydra has proven too powerful...')).toBeTruthy();
    expect(screen.queryByText(/You can still vote/)).toBeNull();
  });

  it('BattleDefeatHeadline fallback without boss', () => {
    render(<BattleDefeatHeadline />);
    expect(screen.getByText('The boss has proven too powerful...')).toBeTruthy();
  });
});

describe('next boss art preload', () => {
  const loaded: string[] = [];

  beforeEach(() => {
    loaded.length = 0;
    vi.stubGlobal(
      'Image',
      class {
        set src(value: string) {
          loaded.push(value);
        }
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    useGameState.setState({ currentLobby: null } as any);
  });

  it('fetches the image and lair of lobby.boss', () => {
    useGameState.setState({ currentLobby: { boss: { sprite: 'heisenbug.png' }, completedTickets: [] } as any });
    render(<BattleTicketArt />);
    expect(loaded).toEqual(['/images/bosses/heisenbug.png', '/images/lairs/test-lab-lair.png']);
  });

  it('fetches nothing without a boss', () => {
    useGameState.setState({ currentLobby: { completedTickets: [] } as any });
    render(<BattleTicketArt />);
    expect(loaded).toEqual([]);
  });
});
