import { memo, useState, type CSSProperties } from 'react';
import { getLairBackground } from '@/lib/bossAssets';
import { useVoteSubmission } from '@/lib/hooks/useVoteSubmission';
import { useGameState } from '@/lib/stores/useGameState';
import { LevelUpShade } from '../LevelUp';
import { ActionButtons } from './ActionButtons';
import { BattleFloats } from './BattleFloats';
import { BattleMenu } from './BattleMenu';
import { HeroLine } from './HeroLine';
import { createPhoneArena, PhoneArenaContext } from './phoneArena';
import { PhoneBar } from './PhoneBar';
import { PhoneBossArea } from './PhoneBossArea';
import { PhoneCombat } from './PhoneCombat';
import { PhoneDiscussion } from './PhoneDiscussion';
import { TicketDetails } from './TicketDetails';
import { VotedLine } from './VotedLine';
import { VotePanel } from './VotePanel';
import './phone-battle.css';

export type PhoneBattleState = 'voting' | 'voted' | 'spectator' | 'reveal' | 'discussion';

// These take no props, so picking a vote renders only the panel.
const MemoBossArea = memo(PhoneBossArea);
const MemoMenu = memo(BattleMenu);
const MemoHeroLine = memo(HeroLine);
const MemoActions = memo(ActionButtons);
const MemoDiscussion = memo(PhoneDiscussion);
const MemoBar = memo(PhoneBar);
const MemoCombat = memo(PhoneCombat);
const MemoFloats = memo(BattleFloats);

/**
 * The battle on a phone: one grid for both orientations, arranged by
 * phone-battle.css, so turning the phone remounts nothing.
 */
export function PhoneBattle() {
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const team = useGameState(s => s.currentPlayer?.team);
  const sprite = useGameState(s => s.currentLobby?.boss?.sprite);
  // The one vote state: the panel, the voted line and the details share it.
  const vote = useVoteSubmission({ toast: false });
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [arena] = useState(() => createPhoneArena(() => setDetailsOpen(true)));

  const state: PhoneBattleState =
    gamePhase === 'discussion' ? 'discussion'
    : gamePhase === 'reveal' || gamePhase === 'scoring' ? 'reveal'
    : team === 'spectators' ? 'spectator'
    : vote.submitted ? 'voted'
    : 'voting';

  return (
    <PhoneArenaContext.Provider value={arena}>
      <div
        className="phone-battle"
        data-phone-shell=""
        data-testid="phone-battle"
        data-state={state}
        // Four vote columns. The grid needs the row count to size the panel.
        style={{ '--vote-rows': Math.ceil(vote.options.length / 4) } as CSSProperties}
      >
        {sprite && (
          <img className="phone-battle-lair" src={getLairBackground(sprite)} alt="" />
        )}
        <div className="phone-battle-shade" />
        <LevelUpShade />
        <div className="phone-battle-box">
          <div className="phone-battle-grid">
            <MemoBossArea />
            {/* Always here, once, and never inside a row that is a button. */}
            <MemoMenu />
            {state !== 'discussion' && (
              <div className="pb-heroes">
                <MemoHeroLine />
              </div>
            )}
            {(state === 'voting' || state === 'discussion') && (
              <div className="pb-panel">
                {state === 'voting' ? <VotePanel vote={vote} /> : <MemoDiscussion />}
              </div>
            )}
            {state === 'voted' && (
              <div className="pb-actions">
                <MemoActions />
              </div>
            )}
            {(state === 'voted' || state === 'spectator' || state === 'reveal') && (
              <div className="pb-voted">
                <VotedLine vote={vote} />
              </div>
            )}
            <div className="pb-bar">
              <MemoBar />
            </div>
          </div>
        </div>
        <MemoCombat />
        <MemoFloats />
        <TicketDetails open={detailsOpen} onOpenChange={setDetailsOpen} vote={vote} />
      </div>
    </PhoneArenaContext.Provider>
  );
}
