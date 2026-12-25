import React, { memo, useCallback, useEffect, useState, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
// Reverted to original approach for simpler fix
import { BossDisplay } from './BossDisplay';
import { ScoreSubmission } from './ScoreSubmission';
import { Discussion } from './Discussion';
import { PlayerHUD } from './PlayerHUD';
import { EmoteModal } from './EmoteModal';
import { RetroCard } from '@/components/ui/retro-card';
import { MusicControls } from '@/components/ui/MusicControls';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { PlayerController } from './PlayerController';
// Team competition components for enhanced multiplayer experience
import { TeamPerformanceTracker } from './TeamPerformanceTracker';
import { TeamCelebration } from './TeamCelebration';
import { TeamCompetitionModal } from './TeamCompetitionModal';
import { TimerDisplay } from './TimerDisplay';
import { useGameState, selectOwnHasSubmitted } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useAudio } from '@/lib/stores/useAudio';
import { useViewport } from '@/lib/hooks/useViewport';
import { FloatingXPManager } from '@/components/game/FloatingXPManager';
import { LevelUpCelebration } from '@/components/game/LevelUpCelebration';
import { useProgression } from '@/lib/stores/useProgression';
import { RotateDeviceOverlay } from './RotateDeviceOverlay';
import { AbilityBar } from './AbilityBar';
import { BossStatusStrip } from './BossStatusStrip';
import { useAbilitySync } from '@/lib/stores/useAbilities';
import { CountdownOverlay } from './CountdownOverlay';
import { ComboNotification } from './ComboNotification';
import { ItemBar } from './combat/ItemBar';

// The HUD children take no props, so memo keeps them out of BattleScreen's own
// re-renders (viewport changes, emotes, sidebar toggle).
const MemoScoreSubmission = memo(ScoreSubmission);
const MemoTimerDisplay = memo(TimerDisplay);
const MemoMusicControls = memo(MusicControls);
const MemoPlayerHUD = memo(PlayerHUD);
const MemoTeamPerformanceTracker = memo(TeamPerformanceTracker);
const MemoTeamCelebration = memo(TeamCelebration);

/**
 * Selects the boss itself so a boss HP update re-renders only the boss view,
 * not BattleScreen and its HUD (perf trace F2).
 */
function BattleBossDisplay({ onAttack }: { onAttack: () => void }) {
  const boss = useGameState(s => s.currentLobby?.boss);
  if (!boss) return null;
  return <BossDisplay boss={boss} onAttack={onAttack} fullscreen />;
}

function handleBossAttack() {
  // The server decides basic-attack damage (gameState.attackBoss ignores this value);
  // the number shown over the boss comes from combat:boss_damaged.
  const damage = Math.floor(Math.random() * 50) + 10;
  useWebSocket.getState().emit('attack_boss', { damage });

  // Play sound effect
  useAudio.getState().playHit();
}

export function BattleScreen() {
  // Narrow selectors: only what this component renders (perf trace F2).
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const hasLobby = useGameState(s => s.currentLobby !== null);
  const hasBoss = useGameState(s => !!s.currentLobby?.boss);
  const hasTeamCompetition = useGameState(s => !!s.currentLobby?.teamCompetition);
  const hasPlayer = useGameState(s => s.currentPlayer !== null);
  const playerTeam = useGameState(s => s.currentPlayer?.team);
  const playerAvatar = useGameState(s => s.currentPlayer?.avatar);
  const hasSubmittedScore = useGameState(selectOwnHasSubmitted);
  const socket = useWebSocket(s => s.socket);
  const fadeInBossMusic = useAudio(s => s.fadeInBossMusic);
  const stopBossMusic = useAudio(s => s.stopBossMusic);
  const levelUp = useProgression(s => s.levelUp);
  const viewport = useViewport();
  // Class abilities live on this screen: the old phases/BattlePhase (where they used to
  // be wired) is not mounted by the live app.
  useAbilitySync();
  // Collapsible sidebar state
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  
  // Refs for timeout cleanup and component mount tracking
  const timeoutRefs = useRef<Set<NodeJS.Timeout>>(new Set());
  const isMountedRef = useRef(true);

  // Helper function to render collapsible sidebar
  const renderCollapsibleSidebar = (content: React.ReactNode, fullscreenUntilVoted = false) => {
    const hasVoted = hasSubmittedScore;
    const isSmallScreen = viewport.viewportWidth < 768;
    const showFullscreen = fullscreenUntilVoted && !hasVoted && isSmallScreen;

    return (
    // Vertical placement is owned by .battle-sidebar-frame in mobile.css: it starts
    // below the boss card (55.1 UAT test 2, option (a)).
    <div className="battle-sidebar-frame fixed right-0 z-50">
      {/* Sidebar Panel */}
      <div
        className={`battle-sidebar bg-black bg-opacity-95 border-l-2 border-retro-border border-t-2 border-b-2 h-full transition-all duration-300 ease-in-out overflow-hidden shadow-2xl ${
          sidebarExpanded ? 'w-[50vw]' : 'w-0'
        } ${showFullscreen ? 'sidebar-fullscreen' : ''}`}
        data-no-shoot
      >
        <div className="game-scroll h-full overflow-y-auto p-4 text-white">
          {content}
        </div>
      </div>
      
      {/* Toggle Button - Attached to sidebar edge */}
      <button
        onClick={() => setSidebarExpanded(!sidebarExpanded)}
        className="battle-sidebar-toggle absolute bg-black bg-opacity-95 border-2 border-retro-accent rounded-l-lg p-3 hover:bg-opacity-100 hover:border-retro-accent-bright transition-all duration-300 shadow-2xl"
        style={{ 
          left: '-48px', // Always positioned at left edge of sidebar
          top: '12px' // Sits at the panel's top-left edge
        }}
        data-no-shoot
        title={sidebarExpanded ? 'Hide Sidebar' : 'Show Sidebar'}
      >
        {sidebarExpanded ? (
          <ChevronRight className="w-5 h-5 text-retro-accent" />
        ) : (
          <ChevronLeft className="w-5 h-5 text-retro-accent" />
        )}
      </button>
    </div>
  );
  };

  // Auto-expand sidebar on battle start (small screens get fullscreen overlay)
  useEffect(() => {
    if (gamePhase === 'battle' && viewport.viewportWidth < 768) {
      setSidebarExpanded(true);
    }
  }, [gamePhase, viewport.viewportWidth]);

  // Hide root page scrollbar during battle phases using CSS class to avoid React conflicts
  useEffect(() => {
    const battlePhases = ['battle', 'discussion', 'reveal'];
    const shouldHideScrollbar = battlePhases.includes(gamePhase || '');
    
    // Use CSS class toggle instead of direct style manipulation
    if (shouldHideScrollbar) {
      document.body.classList.add('battle-mode-no-scroll');
    } else {
      document.body.classList.remove('battle-mode-no-scroll');
    }

    // Cleanup on unmount
    return () => {
      document.body.classList.remove('battle-mode-no-scroll');
    };
  }, [gamePhase]);

  // Cleanup all timeouts on unmount and track component state
  useEffect(() => {
    isMountedRef.current = true;
    
    return () => {
      isMountedRef.current = false;
      // Clear all tracked timeouts to prevent DOM manipulation errors.
      // Intentionally reads the live ref at unmount time — disable applies to the .clear() call ESLint flags below.
      timeoutRefs.current.forEach(timeoutId => {
        clearTimeout(timeoutId);
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
      timeoutRefs.current.clear();
    };
  }, []);

  // Emote system state
  const [showEmoteModal, setShowEmoteModal] = useState(false);
  const [emotes, setEmotes] = useState<Record<string, {
    message: string;
    timestamp: number;
    x: number;
    y: number;
  }>>({});
  const playerPositionsRef = useRef<Record<string, { x: number, y: number }>>({});

  // Team Competition Modal state
  const [showTeamCompetitionModal, setShowTeamCompetitionModal] = useState(false);

  // Handle emote modal open event from PlayerController
  useEffect(() => {
    const handleOpenEmoteModal = () => {
      if (gamePhase === 'battle') {
        setShowEmoteModal(true);
      }
    };

    window.addEventListener('openEmoteModal', handleOpenEmoteModal);
    return () => {
      window.removeEventListener('openEmoteModal', handleOpenEmoteModal);
    };
  }, [gamePhase]);

  // Tab belongs to PlayerController's controls modal ("Hit Tab for controls").
  // Team Stats opens from its button below. Two window Tab listeners raced:
  // React flushes the first listener's state update before the next listener
  // runs on a real key press, PlayerController re-registered its listener
  // mid-dispatch, and its Tab handler was skipped — controls never opened in
  // a team battle (UAT bug #2).

  // Handle battle emotes from other players
  useEffect(() => {
    if (!socket) return;

    const handleBattleEmote = ({ playerId, message, x, y }: { 
      playerId: string; 
      message: string; 
      x: number; 
      y: number; 
    }) => {
      const timestamp = Date.now();
      setEmotes(prev => ({
        ...prev,
        [playerId]: { message, timestamp, x, y }
      }));

      // Auto-remove emote after 3.5 seconds
      const timeoutId = setTimeout(() => {
        // Only update state if component is still mounted
        if (isMountedRef.current) {
          setEmotes(prev => {
            const newEmotes = { ...prev };
            delete newEmotes[playerId];
            return newEmotes;
          });
        }
        timeoutRefs.current.delete(timeoutId);
      }, 3500);
      timeoutRefs.current.add(timeoutId);
    };

    socket.on('battle_emote', handleBattleEmote);
    return () => {
      socket.off('battle_emote', handleBattleEmote);
    };
  }, [socket]);

  // Handle emote submission
  const handleEmoteSubmit = (message: string) => {
    const currentPlayer = useGameState.getState().currentPlayer;
    if (!currentPlayer) return;
    const emit = useWebSocket.getState().emit;

    // Get current player's actual screen position
    const myScreenPosition = playerPositionsRef.current[currentPlayer.id];
    const myPosition = myScreenPosition 
      ? {
          x: myScreenPosition.x,
          y: myScreenPosition.y
        }
      : { x: viewport.viewportWidth / 2, y: viewport.viewportHeight / 2 }; // Fallback to center if position not found

    // Emit emote to server
    emit('battle_emote', { message, x: myPosition.x, y: myPosition.y });
    
    // Show emote locally
    const timestamp = Date.now();
    setEmotes(prev => ({
      ...prev,
      [currentPlayer.id]: { 
        message, 
        timestamp, 
        x: myPosition.x, 
        y: myPosition.y
      }
    }));
    
    // Auto-remove emote after 3.5 seconds
    const timeoutId = setTimeout(() => {
      // Only update state if component is still mounted
      if (isMountedRef.current) {
        setEmotes(prev => {
          const newEmotes = { ...prev };
          delete newEmotes[currentPlayer.id];
          return newEmotes;
        });
      }
      timeoutRefs.current.delete(timeoutId);
    }, 3500);
    timeoutRefs.current.add(timeoutId);
  };

  // Handle boss music when entering/leaving battle
  useEffect(() => {
    if (gamePhase === 'battle' && useGameState.getState().currentLobby?.boss) {
      // Fade in boss music when battle starts
      fadeInBossMusic();
    } else {
      // Stop boss music when leaving battle
      stopBossMusic();
    }

    // Cleanup on unmount
    return () => {
      stopBossMusic();
    };
    // currentLobby?.boss deliberately excluded — including it re-runs the music effect on any boss state change (HP, etc.).
  }, [gamePhase, fadeInBossMusic, stopBossMusic]);

  const handlePlayerPositionsUpdate = useCallback((positions: Record<string, { x: number; y: number }>) => {
    playerPositionsRef.current = positions;
  }, []);

  const renderGamePhase = () => {
    if (!hasLobby) return null;

    // Use phase-specific key to create fresh DOM tree for each phase transition
    // This prevents DOM reconciliation errors when switching between drastically different UIs
    return (
      <div key={`phase-${gamePhase}`} className="relative w-full h-full">
        {renderPhaseContent()}
      </div>
    );
  };

  const renderPhaseContent = () => {
    if (!hasLobby) return null;
    
    // Define phaseKey for consistent component keys
    const phaseKey = `phase-${gamePhase}`;
    
    switch (gamePhase) {
      case 'battle':
        if (!hasBoss) return null;
        return (
          <div className="relative">
            {/* Fullscreen Boss Background */}
            <BattleBossDisplay onAttack={handleBossAttack} />
            
            {/* Collapsible Sidebar */}
            {renderCollapsibleSidebar(<MemoScoreSubmission />, true)}

            {/* Timer Display - Top Left */}
            <MemoTimerDisplay />

            {/* Boss Music Controls - Top Right */}
            <div
              className="absolute top-6 right-6 z-[60]"
              style={{
                paddingTop: 'env(safe-area-inset-top, 0px)',
                paddingRight: 'env(safe-area-inset-right, 0px)'
              }}
              data-no-shoot
            >
              <MemoMusicControls />
            </div>

            {/* Player Character Controller */}
            <div className="absolute inset-0 z-70" style={{ pointerEvents: 'auto' }}>
              <ErrorBoundary fallback={<div className="error-recovery-player" />}>
                <PlayerController 
                  onPlayerPositionsUpdate={handlePlayerPositionsUpdate}
                />
              </ErrorBoundary>
            </div>

            {/* Team Competition Components */}
            <MemoTeamPerformanceTracker />
            <MemoTeamCelebration />

            {/* XP System UI - Floating numbers */}
            <FloatingXPManager />

            {/* Damage and heal numbers float over each avatar (PlayerCharacter) */}

            {/* XP Bar is rendered inside PlayerHUD */}

            {/* Level-up celebration - Fullscreen overlay */}
            {levelUp?.active && hasPlayer && playerAvatar && (
              <LevelUpCelebration playerClass={playerAvatar} />
            )}
          </div>
        );

      case 'reveal':
        return (
          <div key={phaseKey} className="text-center p-6">
            <RetroCard title="Revealing Estimates...">
              <div className="space-y-4">
                <div className="text-2xl">⏳</div>
                <p>Calculating team consensus...</p>
              </div>
            </RetroCard>
          </div>
        );

      case 'discussion':
        if (!hasBoss) return null;
        return (
          <div key={phaseKey} className="relative">
            {/* Fullscreen Boss Background */}
            <BattleBossDisplay onAttack={handleBossAttack} />
            
            {/* Collapsible Sidebar */}
            {renderCollapsibleSidebar(<Discussion />)}

            {/* Timer Display - Top Left */}
            <MemoTimerDisplay />
            
            {/* Boss Music Controls - Top Right */}
            <div
              className="absolute top-6 right-6 z-[60]"
              style={{
                paddingTop: 'env(safe-area-inset-top, 0px)',
                paddingRight: 'env(safe-area-inset-right, 0px)'
              }}
              data-no-shoot
            >
              <MemoMusicControls />
            </div>

            {/* Team Competition Components */}
            <MemoTeamPerformanceTracker />
            <MemoTeamCelebration />
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <>
      <RotateDeviceOverlay />
    <div className="battle-screen relative">
      {renderGamePhase()}
      <div className="relative z-45">
        <MemoPlayerHUD />
      </div>

      {/* Emote Display Bubbles */}
      {Object.entries(emotes).map(([playerId, emote]) => {
        // Use current player position instead of fixed coordinates to follow character movement
        const currentPlayerPosition = playerPositionsRef.current[playerId];
        
        // If player position not found, don't render the emote (they may have left)
        if (!currentPlayerPosition) {
          return null;
        }
        
        const screenX = currentPlayerPosition.x;
        const screenY = currentPlayerPosition.y;
        
        // Convert from bottom-up player coordinates to top-down CSS coordinates
        const cssY = viewport.viewportHeight - screenY;
        
        return (
          <div
            key={playerId}
            className="absolute z-50 pointer-events-none animate-bounce"
            style={{
              left: `${screenX}px`,
              top: `${cssY - 80}px`, // Position above character (character is ~60px tall)
              transform: 'translateX(-50%)' // Center horizontally on character
            }}
          >
            <div className="bg-white bg-opacity-95 rounded-lg px-3 py-2 shadow-lg border-2 border-gray-300 max-w-xs">
              <div className="text-black text-sm font-bold break-words">
                {emote.message}
              </div>
              <div 
                className="absolute top-full left-1/2 transform -translate-x-1/2
                           w-0 h-0 border-l-[8px] border-r-[8px] border-t-[8px] 
                           border-l-transparent border-r-transparent border-t-white"
              />
            </div>
          </div>
        );
      })}

      {/* Emote Modal */}
      <EmoteModal 
        isOpen={showEmoteModal}
        onClose={() => setShowEmoteModal(false)}
        onSubmit={handleEmoteSubmit}
      />

      {/* E Key Hint - only show during battle */}
      {gamePhase === 'battle' && (
        <div className="absolute top-20 left-6 z-40" data-no-shoot>
          <div className="bg-purple-900 bg-opacity-70 rounded-lg px-3 py-2 border border-purple-400">
            <div className="text-purple-200 font-bold text-sm flex items-center gap-2">
              <span className="bg-purple-600 px-2 py-1 rounded text-xs font-mono">E</span>
              Emote
            </div>
          </div>
        </div>
      )}

      {/* Team Stats button - only during battle and if team competition exists */}
      {gamePhase === 'battle' && hasTeamCompetition && (
        <div className="absolute top-36 left-6 z-40" data-no-shoot>
          <button
            type="button"
            onClick={() => setShowTeamCompetitionModal(true)}
            className="bg-cyan-900 bg-opacity-70 hover:bg-opacity-90 rounded-lg px-3 py-2 border border-cyan-400 text-cyan-200 font-bold text-sm flex items-center gap-2 pointer-events-auto"
          >
            <span aria-hidden="true">🏆</span>
            Team Stats
          </button>
        </div>
      )}

      {/* Class abilities (and the DEV class-XP grant in development). Higher on short
          screens: the bottom HUD starts just under the buttons and would hide the
          "Silenced Ns" caption. */}
      {gamePhase === 'battle' && hasPlayer && playerTeam !== 'spectators' && (
        <div className="absolute top-52 [@media(max-height:500px)]:top-[188px] left-6 z-40 pointer-events-auto" data-no-shoot>
          <AbilityBar />
        </div>
      )}

      {/* Phone copy of the boss warnings, right of the ability buttons. The panel
          width mirrors .battle-sidebar (w-[50vw], and mobile.css in short landscape). */}
      {gamePhase === 'battle' && hasPlayer && (
        <BossStatusStrip
          panelOpen={sidebarExpanded}
          panelWidth={
            viewport.viewportWidth > viewport.viewportHeight && viewport.viewportHeight <= 500
              ? 'max(35vw, 320px)'
              : '50vw'
          }
        />
      )}

      {/* Combat items (earned when a ticket closes); the server only accepts
          them mid-battle */}
      {gamePhase === 'battle' && hasPlayer && playerTeam !== 'spectators' && (
        <div className="absolute top-72 left-6 z-40 pointer-events-auto" data-no-shoot>
          <ItemBar />
        </div>
      )}

      {/* LIMIT BREAK countdown, then combo and consensus-ultimate callouts
          (later in the DOM, so they paint over the countdown's backdrop).
          Both read their own stores and render nothing when idle. They sit
          outside the phase switch so they survive the remount when consensus
          moves the lobby on. */}
      <CountdownOverlay />
      <ComboNotification />

      {/* Team Competition Modal */}
      <TeamCompetitionModal
        isOpen={showTeamCompetitionModal}
        onClose={() => setShowTeamCompetitionModal(false)}
      />

    </div>
    </>
  );
}
