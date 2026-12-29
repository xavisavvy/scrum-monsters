import React, { useState, useEffect, useCallback, useReducer, useRef } from 'react';
import QRCode from 'react-qr-code';
import { RetroButton } from '@/components/ui/retro-button';
import { RetroCard } from '@/components/ui/retro-card';
import { SpriteRenderer } from './SpriteRenderer';
import { EmoteModal } from './EmoteModal';
import { LobbyAvatar } from './LobbyAvatar';
import { LobbyReadyButton } from './LobbyReadyButton';
import { NudgeButton, ReadyCount } from './Nudge';
import { LobbySettingsDialog } from './LobbySettingsDialog';
import { MusicControls } from '@/components/ui/MusicControls';
import { ActionPad, Dpad } from './MobileControls';
import { ListedName } from './ListedName';
import { OfflineLabel } from './OfflineLabel';
import { TavernScene } from './TavernScene';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useGameState } from '@/lib/stores/useGameState';
import { useLobbyTheme } from '@/lib/hooks/useLobbyTheme';
import { LobbyGameModeBar } from './GameModeBadge';
import { isOverlayKeyEvent } from '@/lib/utils/overlayKeys';
import { LOBBY_COPY, getStartButtonLabel } from './gameModeCopy';
import { getGameMode } from '@shared/gameMode';
import { SpriteDirection } from '@/hooks/useSpriteAnimation';
import { TEAM_NAMES, AVATAR_CLASSES, TeamType, JiraTicket, TimerSettings, JiraSettings, EstimationSettings, Player, AvatarClass } from '@/lib/gameTypes';
import { LobbySettingsStorage } from '@/lib/utils/lobbySettingsStorage';
import { TeamPreferenceStorage } from '@/lib/utils/teamPreferenceStorage';
import { detectMagicWords, MagicEffectType } from '@/lib/utils/magicWords';
import { buffReducer, initialBuffState } from '@/lib/reducers/buffReducer';
import { applySpellEffects, replaySpellLog } from '@/lib/utils/applySpellEffects';
import { subscribeSpellSnapshot } from '@/lib/lobby/spellSnapshotBuffer';
import { useLobbyMovement } from '@/lib/hooks/useLobbyMovement';
import { useRemoteAvatarMotion } from '@/lib/lobby/useRemoteAvatarMotion';
import { useQuality } from '@/lib/settings/qualitySettings';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { toast } from 'sonner';
import { AvatarSelection } from './AvatarSelection';
import { EmptyState } from '@/components/ui/EmptyState';
import { PlayerListSkeleton } from '@/components/ui/LoadingSkeleton';
import { invitePath } from '@shared/invitePath';
import { isSafeJiraBaseUrl } from '@shared/jiraUrl';
import type { LobbySpellSnapshotEntry } from '@shared/lobbySpells';
import { useCanPerform, useIsCoHost } from '@/lib/permissions';
import { PlayerActionsMenu } from '@/components/game/PlayerActionsMenu';
import { RoleBadge } from '@/components/game/RoleBadge';
import { useFitAboveFloor } from '@/lib/hooks/useFitAboveFloor';
import { Check, Copy, MessageCircle, Pencil, Trash2, X } from 'lucide-react';
import { PhoneLobby, type LobbyTabId } from './phone/PhoneLobby';
import { LobbyMenu } from './phone/LobbyMenu';
import { useLobbyChangeCues } from '@/lib/hooks/useLobbyChangeCues';

/** A second press of the start button inside this is part of the same click. */
const START_RETRY_MS = 1000;

// CSS Animation for spectator pulsing effect
const spectatorStyles = `
  @keyframes spectatorPulse {
    0%, 100% { opacity: 0.5; }
    50% { opacity: 0.8; }
  }

  @keyframes tavernDarkPulse {
    0%, 100% {
      background: rgba(0, 0, 0, 0.85);
      box-shadow: inset 0 0 100px rgba(139, 0, 0, 0.3);
    }
    50% {
      background: rgba(20, 0, 0, 0.9);
      box-shadow: inset 0 0 150px rgba(255, 0, 0, 0.5);
    }
  }

  @keyframes dragonFlyAcross {
    0% {
      transform: translateX(-200px) translateY(-50px) scaleX(-1);
      opacity: 0;
    }
    10% {
      transform: translateX(0) translateY(-30px) scaleX(-1);
      opacity: 1;
    }
    45% {
      transform: translateX(var(--target-x)) translateY(0) scaleX(-1);
    }
    55% {
      transform: translateX(var(--target-x)) translateY(20px) scaleX(-1) scale(1.2);
    }
    70% {
      transform: translateX(calc(var(--target-x) + 100px)) translateY(-20px) scaleX(-1);
    }
    100% {
      transform: translateX(calc(100vw + 200px)) translateY(-100px) scaleX(-1);
      opacity: 0;
    }
  }

  @keyframes chaosRainbow {
    0% { background: linear-gradient(45deg, rgba(255,0,0,0.3), rgba(255,127,0,0.3)); }
    14% { background: linear-gradient(90deg, rgba(255,127,0,0.3), rgba(255,255,0,0.3)); }
    28% { background: linear-gradient(135deg, rgba(255,255,0,0.3), rgba(0,255,0,0.3)); }
    42% { background: linear-gradient(180deg, rgba(0,255,0,0.3), rgba(0,0,255,0.3)); }
    57% { background: linear-gradient(225deg, rgba(0,0,255,0.3), rgba(75,0,130,0.3)); }
    71% { background: linear-gradient(270deg, rgba(75,0,130,0.3), rgba(148,0,211,0.3)); }
    85% { background: linear-gradient(315deg, rgba(148,0,211,0.3), rgba(255,0,0,0.3)); }
    100% { background: linear-gradient(360deg, rgba(255,0,0,0.3), rgba(255,127,0,0.3)); }
  }

  @keyframes discoFlash {
    0%, 100% { opacity: 0.2; }
    50% { opacity: 0.5; }
  }

  @keyframes screenShake1 {
    0%, 100% { transform: translate(0, 0); }
    25% { transform: translate(-2px, 1px); }
    50% { transform: translate(2px, -1px); }
    75% { transform: translate(-1px, 2px); }
  }

  @keyframes screenShake2 {
    0%, 100% { transform: translate(0, 0); }
    25% { transform: translate(-4px, 2px); }
    50% { transform: translate(4px, -2px); }
    75% { transform: translate(-2px, 4px); }
  }

  @keyframes afterimageFade {
    from { opacity: 0.6; }
    to { opacity: 0; }
  }

  @keyframes screenShake3 {
    0%, 100% { transform: translate(0, 0); }
    25% { transform: translate(-6px, 3px); }
    50% { transform: translate(6px, -3px); }
    75% { transform: translate(-3px, 6px); }
  }
`;

/**
 * Staggered spawn x for the index-th remote player (the local player spawns at x:200). Remote
 * avatars stand here until their first movement broadcast.
 */
function remoteSpawnX(index: number, spacing = 120): number {
  return 200 + ((index % 5) + 1) * spacing;
}

/** Desktop: just over the widest name tag (LobbyAvatar `clampName`), less when the window has no room. */
function desktopSpawnSpacing(): number {
  return Math.max(120, Math.min(168, Math.floor((window.innerWidth - 264) / 5)));
}

const TEAM_DESCRIPTIONS: Record<TeamType, string> = {
  developers: 'Estimate story points and develop features',
  qa: 'Provide testing perspective and quality insights',
  spectators: 'Observe the session without voting',
};

export function Lobby() {
  const phone = useIsMobile();
  // Above the choice of layout, so the open tab survives turning the phone.
  const [phoneTab, setPhoneTab] = useState<LobbyTabId>('party');
  // The picker shows in the lobby's place, but the lobby stays mounted: half-typed
  // tickets, the open tab and your spot in the Tavern are still there afterwards.
  const [changingCharacter, setChangingCharacter] = useState(false);
  const [uncopiedLink, setUncopiedLink] = useState<string | null>(null);
  const [newTicketTitle, setNewTicketTitle] = useState('');
  const [showQRCode, setShowQRCode] = useState(false);
  const [showCopiedNotification, setShowCopiedNotification] = useState(false);
  const [duplicateNotification, setDuplicateNotification] = useState<string | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [isEditingLobbyName, setIsEditingLobbyName] = useState(false);
  const [editedLobbyName, setEditedLobbyName] = useState('');
  
  // Player movement state for lobby walking
  const [keys, setKeys] = useState<Set<string>>(new Set());
  const [playerPositions, setPlayerPositions] = useState<Record<string, { x: number; direction: SpriteDirection; isMoving: boolean; isJumping?: boolean; jumpHeight?: number; lastUpdate?: number; timeoutId?: NodeJS.Timeout; isCharging?: boolean; chargePower?: number }>>({});
  const [myPosition, setMyPosition] = useState({ x: 200, direction: 'right' as SpriteDirection });
  
  // Simple jumping state
  const [jumpState, setJumpState] = useState({
    isJumping: false,
    jumpHeight: 0
  });
  
  // Movement constants
  const moveSpeed = 3;
  const characterSize = 64; // Match PlayerController
  const movementAreaRef = React.useRef<HTMLDivElement>(null);
  
  // State for dropping avatar animations
  const [droppingAvatars, setDroppingAvatars] = React.useState<Array<{
    id: string;
    avatar: string;
    x: number;
    startTime: number;
  }>>([]);
  const [, setDoorAnimation] = React.useState({ isOpen: false, isOpening: false });
  
  // Emote system state
  const [showEmoteModal, setShowEmoteModal] = useState(false);
  const [emotes, setEmotes] = useState<Record<string, {
    message: string;
    timestamp: number;
    x: number;
    y: number;
  }>>({});

  // Magic effects state - tracks active effects per player
  const [magicEffects, setMagicEffects] = useState<Record<string, {
    effects: MagicEffectType[];
    x: number;
    timestamp: number;
  }>>({});

  // MAINT-12: 10 magic-effect useState slots consolidated into one useReducer.
  // flyHeight, invisibleFlicker, screenShake stay as separate useState (continuous/timer-driven).
  const [buffState, dispatch] = useReducer(buffReducer, initialBuffState);
  const {
    deadPlayers, flyingPlayers, frozenPlayers, petrifiedPlayers,
    tavernDarkMode, chaosMode, invisiblePlayers, dragonAttack, speedBuffs, sizeBuffs,
  } = buffState;

  // flyHeight stays as separate useState — updated every 16ms by movement loop
  const localAvatarElRef = React.useRef<HTMLDivElement | null>(null);
  const setLocalAvatarEl = useCallback((el: HTMLDivElement | null) => {
    localAvatarElRef.current = el;
    if (el && !el.style.transform) {
      el.style.transform = `translate3d(${myPositionRef.current.x}px, 0px, 0)`;
    }
  }, []);
  const [flyHeight, setFlyHeight] = useState(0); // Current fly height for local player

  // Flicker state - controls random brief visibility of invisible players for others
  // (2s setInterval timer — not driven by spell dispatch)
  const [invisibleFlicker, setInvisibleFlicker] = useState<Record<string, boolean>>({});

  // Refs to track current state for socket event handlers (avoids stale closures)
  // Note: currentLobbyRef is declared after useGameState hook below
  const flyingPlayersRef = React.useRef(flyingPlayers);
  const playerPositionsRef = React.useRef(playerPositions);
  const myPositionRef = React.useRef(myPosition);
  const invisiblePlayersRef = React.useRef(invisiblePlayers);

  // Keep refs in sync with state
  React.useEffect(() => { flyingPlayersRef.current = flyingPlayers; }, [flyingPlayers]);
  React.useEffect(() => { playerPositionsRef.current = playerPositions; }, [playerPositions]);
  React.useEffect(() => { myPositionRef.current = myPosition; }, [myPosition]);
  React.useEffect(() => { invisiblePlayersRef.current = invisiblePlayers; }, [invisiblePlayers]);

  // MAINT-11: Promote buff/jump values to refs to prevent the 16ms movement interval
  // from being recreated on every frame tick (jumpState.jumpHeight changes ~60x/jump via rAF).
  // Pattern mirrors the existing flyingPlayersRef/invisiblePlayersRef block above (L258-267).
  // Note: speedBuffsRef and sizeBuffsRef are declared after the corresponding useState below.
  const jumpHeightRef = React.useRef(0);
  React.useEffect(() => { jumpHeightRef.current = jumpState.jumpHeight; }, [jumpState.jumpHeight]);

  const frozenPlayersRef = React.useRef(frozenPlayers);
  React.useEffect(() => { frozenPlayersRef.current = frozenPlayers; }, [frozenPlayers]);

  const petrifiedPlayersRef = React.useRef(petrifiedPlayers);
  React.useEffect(() => { petrifiedPlayersRef.current = petrifiedPlayers; }, [petrifiedPlayers]);

  const deadPlayersRef = React.useRef(deadPlayers);
  React.useEffect(() => { deadPlayersRef.current = deadPlayers; }, [deadPlayers]);

  // MAINT-12: speedBuffs and sizeBuffs are now in buffState (useReducer).
  // Refs maintained for movement loop — declared here to satisfy TDZ ordering
  // (speedBuffs/sizeBuffs destructured from buffState above, available at this point).
  const speedBuffsRef = React.useRef(speedBuffs);
  React.useEffect(() => { speedBuffsRef.current = speedBuffs; }, [speedBuffs]);

  const sizeBuffsRef = React.useRef(sizeBuffs);
  React.useEffect(() => { sizeBuffsRef.current = sizeBuffs; }, [sizeBuffs]);

  // Screen shake state - intensity 0-3 based on enlarged player movement
  const [screenShake, setScreenShake] = useState(0);

  // Afterimage trail state for haste/slow effects
  const [afterimages, setAfterimages] = useState<Array<{
    id: string;
    playerId: string;
    x: number;
    y: number; // Jump height at time of creation
    timestamp: number;
    type: 'haste' | 'slow';
  }>>([]);

  const { emit, socket } = useWebSocket();
  const currentLobby = useGameState((s) => s.currentLobby);
  // Keep the Battle Teams card above the tavern floor so it doesn't hide the avatars' name tags.
  const teamListRef = useRef<HTMLDivElement>(null);
  const teamListMaxHeight = useFitAboveFloor(teamListRef, 24, [
    currentLobby?.players.length,
    currentLobby?.name,
    currentLobby?.gamePhase,
  ]);
  const currentPlayer = useGameState((s) => s.currentPlayer);
  const inviteLink = useGameState((s) => s.inviteLink);
  const reducedAnimations = useQuality((s) => s.animations === 'reduced');

  // Ref for currentLobby (declared here because it depends on useGameState)
  const currentLobbyRef = React.useRef(currentLobby);
  React.useEffect(() => { currentLobbyRef.current = currentLobby; }, [currentLobby]);
  // Removed old charge system variables - using simple jump instead

  // What the phone's change dots watch besides the lobby itself.
  const [tavernSignal, setTavernSignal] = useState(0);
  const [syncCount, setSyncCount] = useState(0);
  const ownTicketIdsRef = useRef(new Set<string>());
  useEffect(() => {
    if (!socket) return;
    // A full snapshot (join or reconnect) is not a change anybody needs a dot for.
    const handleSync = () => setSyncCount((n) => n + 1);
    socket.on('lobby_sync', handleSync);
    socket.on('system:full_state', handleSync);
    return () => {
      socket.off('lobby_sync', handleSync);
      socket.off('system:full_state', handleSync);
    };
  }, [socket]);
  const tabDots = useLobbyChangeCues({
    tab: phoneTab,
    players: currentLobby?.players,
    tickets: currentLobby?.tickets,
    tavernSignal,
    selfId: currentPlayer?.id,
    ownTicketIds: ownTicketIdsRef.current,
    resetKey: syncCount,
  });

  // Lobby background music (D-07: shared hook)
  useLobbyTheme(currentLobby?.gamePhase === 'lobby');

  // Auto-apply saved team preference when joining lobby
  useEffect(() => {
    if (!currentLobby || !currentPlayer || currentLobby.gamePhase !== 'lobby') return;

    const savedTeam = TeamPreferenceStorage.loadTeam();
    if (savedTeam && savedTeam !== currentPlayer.team) {
      // Apply saved team preference
      emit('change_own_team', { team: savedTeam });
    }
    // Only run when joining a new lobby — currentPlayer/emit churn shouldn't re-fire the team auto-apply.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLobby?.id]);

  // MAINT-12: Reset all buff state when leaving lobby phase (one dispatch replaces 7 setters).
  useEffect(() => {
    if (currentLobby?.gamePhase && currentLobby.gamePhase !== 'lobby') {
      dispatch({ type: 'PHASE_RESET' });
      setAfterimages([]);
      setFlyHeight(0);
      setInvisibleFlicker({});
    }
  }, [currentLobby?.gamePhase]);

  // Random flicker effect for invisible players (makes them briefly visible to others)
  useEffect(() => {
    if (invisiblePlayers.size === 0) return;

    const flickerInterval = setInterval(() => {
      // For each invisible player, randomly decide if they flicker visible
      const newFlicker: Record<string, boolean> = {};
      invisiblePlayers.forEach(playerId => {
        // 15% chance to flicker visible every 2 seconds
        newFlicker[playerId] = Math.random() < 0.15;
      });
      setInvisibleFlicker(newFlicker);

      // Auto-hide after 400ms
      setTimeout(() => {
        setInvisibleFlicker({});
      }, 400);
    }, 2000);

    return () => clearInterval(flickerInterval);
  }, [invisiblePlayers]);

  // Handle keyboard input for lobby movement
  useEffect(() => {
    if (currentLobby?.gamePhase !== 'lobby' || changingCharacter) return;
    
    const handleKeyDown = (event: KeyboardEvent) => {
      // Ignore input if user is typing in an input field
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.contentEditable === 'true') {
        return;
      }

      // An open dialog, popover or menu owns its keys.
      if (isOverlayKeyEvent(event)) return;

      // Arrow keys on a phone lobby tab move between the tabs, not the avatar.
      if (event.code.startsWith('Arrow') && target.closest?.('[role="tab"]')) return;

      // Handle emote key (E)
      if (event.code === 'KeyE') {
        event.preventDefault();
        setShowEmoteModal(true);
        return;
      }

      // Space presses the button that keyboard focus is on. After a mouse click
      // focus stays on the button without showing, and Space still jumps.
      if (event.code === 'Space' && target.closest?.('button:focus-visible, a[href]:focus-visible')) return;

      // Handle jump (Spacebar)
      if (event.code === 'Space') {
        event.preventDefault();
        if (!jumpState.isJumping) {
          // Start simple jump
          setJumpState({
            isJumping: true,
            jumpHeight: 0
          });
          // Emit jump start to other players
          emit('lobby_player_jump', { isJumping: true });
        }
        return;
      }

      // Prevent default for movement keys to avoid page scrolling
      // Include up/down for flying players
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(event.code)) {
        event.preventDefault();

        // Only add key if it's not already pressed (prevents key repeat)
        setKeys(prev => {
          if (prev.has(event.code)) return prev; // Key already pressed
          return new Set(prev).add(event.code);
        });
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      // Ignore input if user is typing in an input field
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.contentEditable === 'true') {
        return;
      }

      // No spacebar handling needed in keyup for simple jump

      // Always remove the key on keyup
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(event.code)) {
        setKeys(prev => {
          const newKeys = new Set(prev);
          newKeys.delete(event.code);
          return newKeys;
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
    // Keyboard listeners register once per phase change; emit/jumpState read latest values via closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLobby?.gamePhase, changingCharacter]);

  // Mobile touch input handlers — feed the same keys Set as keyboard input
  const handleMobileKeyDown = useCallback((code: string) => {
    if (code === 'Space') {
      setJumpState(prev => {
        if (prev.isJumping) return prev;
        emit('lobby_player_jump', { isJumping: true });
        return { isJumping: true, jumpHeight: 0 };
      });
      return;
    }
    setKeys(prev => new Set(prev).add(code));
  }, [emit]);

  const handleMobileKeyUp = useCallback((code: string) => {
    setKeys(prev => {
      const next = new Set(prev);
      next.delete(code);
      return next;
    });
  }, []);

  // D-08: remote avatars are interpolated 100 ms behind and moved by transforms from one loop.
  // React hears only about transitions (moving/direction/jump flags).
  const remoteGetXRef = React.useRef<((id: string) => number | null) | null>(null);
  // Spawn slot of every remote player, rebuilt each render (same order as the render below), so
  // a player who has not moved since this client loaded stands, and jumps, where they are drawn.
  const remoteSpawnXRef = React.useRef(new Map<string, number>());
  // A phone's scene is narrower than the spawn row. The shorter side of the screen
  // fits the scene both ways up, so a spawn slot stays put when the phone turns.
  const spawnSlot = (index: number) =>
    phone
      ? remoteSpawnX(index) % (Math.min(window.innerWidth, window.innerHeight) - characterSize + 1)
      : remoteSpawnX(index, desktopSpawnSpacing());
  remoteSpawnXRef.current = new Map(
    (currentLobby?.players ?? [])
      .filter((p) => p.id !== currentPlayer?.id)
      .map((p, index) => [p.id, spawnSlot(index)] as const),
  );
  const getRemoteBaseX = useCallback((id: string) => remoteSpawnXRef.current.get(id) ?? null, []);
  const handleRemoteFlags = useCallback((playerId: string, flags: { isMoving?: boolean; isJumping?: boolean; direction?: SpriteDirection; x?: number }) => {
    setPlayerPositions(prev => {
      const cur = prev[playerId] ?? {
        x: remoteGetXRef.current?.(playerId) ?? remoteSpawnXRef.current.get(playerId) ?? 0,
        direction: 'right' as SpriteDirection,
        isMoving: false,
      };
      return {
        ...prev,
        [playerId]: {
          ...cur,
          ...flags,
          ...(flags.isJumping ? { isCharging: false, chargePower: 0 } : {}),
        },
      };
    });
  }, []);
  const remote = useRemoteAvatarMotion({
    active: currentLobby?.gamePhase === 'lobby',
    onFlagsChange: handleRemoteFlags,
    getBaseX: getRemoteBaseX,
  });

  remoteGetXRef.current = remote.getRemoteX;

  // A phone has no key up for a button that is out of sight: letting go is up to us,
  // or the avatar walks on by itself.
  const releaseKeys = useCallback(() => setKeys((prev) => (prev.size ? new Set<string>() : prev)), []);
  useEffect(() => {
    releaseKeys();
  }, [phoneTab, releaseKeys]);
  useEffect(() => {
    if (!phone) return;
    const upright = window.matchMedia?.('(orientation: portrait)');
    const handleTurn = () => {
      releaseKeys();
      // Turned upright, the scene is narrower: keep our own avatar inside it.
      const maxX = window.innerWidth - characterSize;
      if (upright.matches && myPositionRef.current.x > maxX) {
        const el = localAvatarElRef.current;
        if (el) el.style.transform = `translate3d(${maxX}px, 0px, 0)`;
        setMyPosition((prev) => ({ ...prev, x: maxX }));
      }
    };
    const handleHide = () => {
      if (document.visibilityState === 'hidden') releaseKeys();
    };
    upright?.addEventListener('change', handleTurn);
    document.addEventListener('visibilitychange', handleHide);
    window.addEventListener('pagehide', releaseKeys);
    window.addEventListener('blur', releaseKeys);
    return () => {
      upright?.removeEventListener('change', handleTurn);
      document.removeEventListener('visibilitychange', handleHide);
      window.removeEventListener('pagehide', releaseKeys);
      window.removeEventListener('blur', releaseKeys);
    };
  }, [phone, releaseKeys]);

  // MAINT-13 seam 5 (LAST): movement interval + jump animation extracted to useLobbyMovement.
  // The collapsed dep array from MAINT-11 travels into the hook; refs are stable props, not deps.
  useLobbyMovement({
    keys,
    gamePhase: currentLobby?.gamePhase,
    emit,
    currentPlayerId: currentPlayer?.id,
    characterSize,
    moveSpeed,
    movementAreaRef,
    jumpHeightRef,
    frozenPlayersRef,
    petrifiedPlayersRef,
    flyingPlayersRef,
    speedBuffsRef,
    sizeBuffsRef,
    deadPlayersRef,
    setMyPosition,
    setFlyHeight,
    setAfterimages,
    setScreenShake,
    jumpState,
    setJumpState,
    speedBuffs,
    myPositionX: myPosition.x,
    localAvatarElRef,
    flyHeight,
    isFlying: !!currentPlayer && flyingPlayers.has(currentPlayer.id),
  });

  // Mobile touch jump handler
  const handleAvatarTap = () => {
    if (!jumpState.isJumping) {
      // Emit jump event to other players for mobile tap
      emit('lobby_player_jump', { isJumping: true });
      
      setJumpState({
        isJumping: true,
        jumpHeight: 0
      });
    }
  };

  // Listen for other players' positions in lobby
  useEffect(() => {
    if (!socket || currentLobby?.gamePhase !== 'lobby') return;

    const handleLobbyPlayerPos = ({ playerId, x, y: _y, direction }: { playerId: string; x: number; y: number; direction?: string }) => {
      if (playerId === currentPlayer?.id) return; // Skip own updates

      const movementArea = movementAreaRef.current;
      if (!movementArea) return;
      const maxX = Math.max(0, movementArea.clientWidth - characterSize);
      remote.onRemotePos(
        playerId,
        Math.max(0, Math.min(maxX, (x / 100) * maxX)),
        (direction as SpriteDirection) || 'right',
      );
    };

    const handleLobbyPlayerJump = ({ playerId, isJumping }: { playerId: string; isJumping: boolean }) => {
      if (playerId === currentPlayer?.id) return; // Skip own updates

      remote.onRemoteJump(playerId, isJumping);
    };

    const handleLobbyPlayerCharge = ({ playerId, isCharging, chargePower }: { playerId: string; isCharging: boolean; chargePower?: number }) => {
      if (playerId === currentPlayer?.id) return; // Skip own updates

      setPlayerPositions(prev => ({
        ...prev,
        [playerId]: {
          ...prev[playerId],
          isCharging,
          chargePower: chargePower || 0
        }
      }));
    };

    // Handle new player joining - trigger dropping avatar animation
    const handlePlayerJoined = ({ player }: { player: Player }) => {
      if (player.id === currentPlayer?.id) return; // Skip own joins
      
      // Trigger door opening animation
      setDoorAnimation({ isOpen: false, isOpening: true });
      
      // After door opens, drop the avatar
      setTimeout(() => {
        setDoorAnimation({ isOpen: true, isOpening: false });
        
        const dropX = Math.random() * 60 + 20; // Random position between 20-80%
        setDroppingAvatars(prev => [...prev, {
          id: player.id,
          avatar: player.avatarClass || 'warrior',
          x: dropX,
          startTime: Date.now()
        }]);
        
        // Close door after avatar drops
        setTimeout(() => {
          setDoorAnimation({ isOpen: false, isOpening: false });
        }, 800);
        
        // Remove dropping animation after 2 seconds
        setTimeout(() => {
          setDroppingAvatars(prev => prev.filter(a => a.id !== player.id));
        }, 2000);
      }, 300);
    };

    const handleLobbyEmote = ({ playerId, message, x, y }: {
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
      // The server does not echo our own emote, so this is somebody else's.
      setTavernSignal((n) => n + 1);

      // Detect magic words and trigger effects
      const detectedEffects = detectMagicWords(message);
      if (detectedEffects.length > 0) {
        const lobby = currentLobbyRef.current;

        // MAINT-12: Remote cascade replaced by applySpellEffects (isLocalCast=false).
        // Dragon handled separately below (requires random victim + external setTimeout).
        applySpellEffects(
          detectedEffects,
          message,
          playerId,
          lobby?.players ?? [],
          flyingPlayersRef.current,
          invisiblePlayersRef.current,
          false, // isLocalCast — remote path does NOT call setFlyHeight
          dispatch,
          setFlyHeight,
          null,
          null,
        );

        // Dragon attack (not handled by applySpellEffects — random victim + setTimeout)
        if (detectedEffects.includes('dragon')) {
          if (lobby && lobby.players.length > 1) {
            const eligiblePlayers = lobby.players.filter(p => p.id !== playerId);
            if (eligiblePlayers.length > 0) {
              const victim = eligiblePlayers[Math.floor(Math.random() * eligiblePlayers.length)];
              const victimPos = remote.getRemoteX(victim.id) ?? playerPositionsRef.current[victim.id]?.x ?? 200;
              dispatch({ type: 'DRAGON', victim: victim.id, victimPos });
              setTimeout(() => {
                dispatch({ type: 'DIE', targets: [victim.id] });
              }, 1500);
              setTimeout(() => {
                dispatch({ type: 'DRAGON_END' });
              }, 3500);
            }
          }
        }

        // Get player's X position from playerPositions ref
        const playerPos = playerPositionsRef.current[playerId];
        const effectX = remote.getRemoteX(playerId) ?? playerPos?.x ?? (x / 100) * (movementAreaRef.current?.clientWidth || 800);

        setMagicEffects(prev => ({
          ...prev,
          [playerId]: { effects: detectedEffects, x: effectX, timestamp }
        }));

        // Auto-remove magic effects after 2.5 seconds
        setTimeout(() => {
          setMagicEffects(prev => {
            const newEffects = { ...prev };
            delete newEffects[playerId];
            return newEffects;
          });
        }, 2500);
      }

      // Auto-remove emote after 3.5 seconds
      setTimeout(() => {
        setEmotes(prev => {
          const newEmotes = { ...prev };
          delete newEmotes[playerId];
          return newEmotes;
        });
      }, 3500);
    };

    socket.on('lobby_player_pos', handleLobbyPlayerPos);
    socket.on('player_joined', handlePlayerJoined);
    socket.on('lobby_emote', handleLobbyEmote);
    // S4: rejoin snapshot rebuilds buffs only (no bubbles, sounds or particles).
    // The socket layer buffers it, because on a reload it arrives before Lobby mounts.
    const handleSpellSnapshot = (entries: LobbySpellSnapshotEntry[]) => {
      replaySpellLog(
        entries,
        currentLobbyRef.current?.players ?? [],
        dispatch,
        { flying: flyingPlayersRef.current, invisible: invisiblePlayersRef.current },
      );
    };
    const unsubscribeSpellSnapshot = subscribeSpellSnapshot(handleSpellSnapshot);
    socket.on('lobby_player_jump', handleLobbyPlayerJump);
    socket.on('lobby_player_charge', handleLobbyPlayerCharge);

    return () => {
      socket.off('lobby_player_pos', handleLobbyPlayerPos);
      socket.off('player_joined', handlePlayerJoined);
      socket.off('lobby_emote', handleLobbyEmote);
      unsubscribeSpellSnapshot();
      socket.off('lobby_player_jump', handleLobbyPlayerJump);
      socket.off('lobby_player_charge', handleLobbyPlayerCharge);
    };
  }, [socket, currentLobby?.gamePhase, currentPlayer?.id, remote.onRemotePos, remote.onRemoteJump]);

  // Use tickets from server state instead of local state
  const tickets = currentLobby?.tickets || [];

  const canManageTickets = useCanPerform('manage_tickets');
  const canRunRound = useCanPerform('run_round');
  const canEditSettings = useCanPerform('lobby_settings');
  const isCoHostViewer = useIsCoHost();

  const addTicket = () => {
    if (!canManageTickets) return;
    if (!newTicketTitle.trim()) return;
    
    // Split by comma and create multiple tickets
    const ticketTitles = newTicketTitle
      .split(',')
      .map(title => title.trim())
      .filter(title => title.length > 0);
    
    // Don't proceed if no valid tickets parsed
    if (ticketTitles.length === 0) return;
    
    // Check for duplicates against existing tickets
    const existingTitles = tickets.map(ticket => ticket.title.toLowerCase());
    const duplicates: string[] = [];
    const uniqueTicketTitles: string[] = [];
    
    ticketTitles.forEach(title => {
      const normalizedTitle = title.toLowerCase();
      if (existingTitles.includes(normalizedTitle)) {
        duplicates.push(title);
      } else if (!uniqueTicketTitles.map(t => t.toLowerCase()).includes(normalizedTitle)) {
        uniqueTicketTitles.push(title);
        existingTitles.push(normalizedTitle); // Prevent duplicates within the same batch
      } else {
        duplicates.push(title); // Duplicate within the same input
      }
    });
    
    // Show duplicate notification if any found
    if (duplicates.length > 0) {
      const message = duplicates.length === 1 
        ? `"${duplicates[0]}" is already in the list`
        : `These tickets are already in the list: ${duplicates.join(', ')}`;
      setDuplicateNotification(message);
      
      // Auto-hide notification after 4 seconds
      setTimeout(() => {
        setDuplicateNotification(null);
      }, 4000);
    }
    
    // Only add unique tickets
    if (uniqueTicketTitles.length > 0) {
      const newTickets: JiraTicket[] = uniqueTicketTitles.map(title => ({
        id: Math.random().toString(36).substring(2, 15),
        title,
        description: 'Jira ticket to be estimated by the team'
      }));
      
      newTickets.forEach((ticket) => ownTicketIdsRef.current.add(ticket.id));
      // Send tickets to server for real-time synchronization
      emit('add_tickets', { tickets: newTickets });
    }
    
    setNewTicketTitle('');
  };

  const removeTicket = (ticketId: string) => {
    if (!canManageTickets) return;
    ownTicketIdsRef.current.add(ticketId);
    // Send remove event to server for real-time synchronization  
    emit('remove_ticket', { ticketId });
  };

  // One start_battle per click burst: a second one reaches the server after the
  // phase has moved and comes back as an error toast over the boss intro card.
  const startSentAtRef = useRef(0);
  const startBattle = () => {
    if (!canRunRound || currentLobby?.gamePhase !== 'lobby') return;
    const lobbyTickets = currentLobby?.tickets || [];
    if (lobbyTickets.length === 0) return;
    if (Date.now() - startSentAtRef.current < START_RETRY_MS) return;
    startSentAtRef.current = Date.now();
    emit('start_battle');
  };

  const changeTeam = (team: TeamType) => {
    // Only allow team changes in lobby phase
    if (currentLobby?.gamePhase !== 'lobby') return;

    // Save preference for future sessions
    TeamPreferenceStorage.saveTeam(team);

    emit('change_own_team', { team });
  };

  const startEditingLobbyName = () => {
    if (!canEditSettings || !currentLobby) return;
    setEditedLobbyName(currentLobby.name);
    setIsEditingLobbyName(true);
  };

  const saveLobbyName = () => {

    const trimmedName = editedLobbyName.trim();

    if (!trimmedName) {
      setIsEditingLobbyName(false);
      return;
    }
    if (trimmedName !== currentLobby?.name) {
      emit('update_lobby_name', { name: trimmedName });
    }
    setIsEditingLobbyName(false);
  };

  const cancelEditingLobbyName = () => {
    setIsEditingLobbyName(false);
    setEditedLobbyName('');
  };

  const showCopied = () => {
    setShowCopiedNotification(true);

    // Auto-hide notification after 2 seconds
    setTimeout(() => {
      setShowCopiedNotification(false);
    }, 2000);
  };

  // A phone that cannot copy shows the link, to press and hold. The write stays
  // inside the tap: Safari refuses it any later.
  const copyText = (url: string) => {
    if (!phone) {
      navigator.clipboard.writeText(url);
      showCopied();
      return;
    }
    setUncopiedLink(null);
    try {
      navigator.clipboard.writeText(url).then(showCopied, () => setUncopiedLink(url));
    } catch {
      setUncopiedLink(url);
    }
  };

  const copyInviteLink = () => {
    if (inviteLink) copyText(inviteLink);
  };

  const copyLobbyCode = () => {
    if (currentLobby?.id) {
      // Copy a shareable URL, not just the bare code. Matches the format
      // the server uses for inviteLink (see invitePath) and
      // is what users actually want when they click "copy" — a link they
      // can paste into chat. The server-issued inviteLink is host-only;
      // this gives every player a working share URL.
      copyText(`${window.location.origin}${invitePath(currentLobby)}`);
    }
  };

  // Handle emote submission
  const handleEmoteSubmit = (message: string) => {
    if (!currentPlayer) return;
    
    // Calculate current player position for emote
    const movementArea = movementAreaRef.current;
    if (!movementArea) return;
    
    const maxX = Math.max(0, movementArea.clientWidth - characterSize);
    const percentX = (myPosition.x / maxX) * 100;
    
    // Emit emote to server for other players to see
    emit('lobby_emote', { 
      message, 
      x: percentX, 
      y: 85 // Same Y position as movement
    });
    
    // Show emote locally for current player
    const timestamp = Date.now();
    setEmotes(prev => ({
      ...prev,
      [currentPlayer.id]: {
        message,
        timestamp,
        x: myPosition.x,
        y: 0 // Local position for current player
      }
    }));

    // Detect magic words and trigger effects for local player
    const detectedEffects = detectMagicWords(message);
    if (detectedEffects.length > 0) {
      // MAINT-12: Local cascade replaced by applySpellEffects (isLocalCast=true).
      // Dragon handled separately below (requires random victim + external setTimeout).
      applySpellEffects(
        detectedEffects,
        message,
        currentPlayer.id,
        currentLobby?.players ?? [],
        flyingPlayersRef.current,
        invisiblePlayersRef.current,
        true, // isLocalCast — local path calls setFlyHeight(0) on earthbind/dispel-self
        dispatch,
        setFlyHeight,
        null,
        null,
      );

      // Dragon attack (not handled by applySpellEffects — random victim + setTimeout)
      if (detectedEffects.includes('dragon')) {
        if (currentLobby && currentLobby.players.length > 1) {
          const eligiblePlayers = currentLobby.players.filter(p => p.id !== currentPlayer.id);
          if (eligiblePlayers.length > 0) {
            const victim = eligiblePlayers[Math.floor(Math.random() * eligiblePlayers.length)];
            const victimPos = remote.getRemoteX(victim.id) ?? playerPositions[victim.id]?.x ?? 200;
            dispatch({ type: 'DRAGON', victim: victim.id, victimPos });
            setTimeout(() => {
              dispatch({ type: 'DIE', targets: [victim.id] });
              // Show fire effect on victim
              setMagicEffects(prev => ({
                ...prev,
                [victim.id]: { effects: ['dragon', 'fire'], x: victimPos, timestamp: Date.now() }
              }));
            }, 1500);
            setTimeout(() => {
              dispatch({ type: 'DRAGON_END' });
            }, 3500);
          }
        }
      }

      setMagicEffects(prev => ({
        ...prev,
        [currentPlayer.id]: { effects: detectedEffects, x: myPosition.x, timestamp }
      }));

      // Auto-remove magic effects after 2.5 seconds
      setTimeout(() => {
        setMagicEffects(prev => {
          const newEffects = { ...prev };
          delete newEffects[currentPlayer.id];
          return newEffects;
        });
      }, 2500);
    }

    // Auto-remove emote after 3.5 seconds
    setTimeout(() => {
      setEmotes(prev => {
        const newEmotes = { ...prev };
        delete newEmotes[currentPlayer.id];
        return newEmotes;
      });
    }, 3500);
  };

  const updateTimerSettings = (timerSettings: TimerSettings) => {
    emit('update_timer_settings', { timerSettings });
    // Save to persistent storage for future lobbies
    LobbySettingsStorage.updateTimerSettings(timerSettings);
    toast.success('Settings Saved', {
      description: 'Timer settings have been updated',
      duration: 2000,
      id: 'settings-saved',
    });
  };

  const updateJiraSettings = (jiraSettings: JiraSettings) => {
    emit('update_jira_settings', { jiraSettings });
    // Save to persistent storage for future lobbies
    LobbySettingsStorage.updateJiraSettings(jiraSettings);
    toast.success('Settings Saved', {
      description: 'Jira settings have been updated',
      duration: 2000,
      id: 'settings-saved',
    });
  };

  const updateEstimationSettings = (estimationSettings: EstimationSettings) => {
    if (!canEditSettings || currentLobby?.gamePhase !== 'lobby') return;
    emit('update_estimation_settings', { estimationSettings });
    // Save to persistent storage for future lobbies
    LobbySettingsStorage.updateEstimationSettings(estimationSettings);
    toast.success('Settings Saved', {
      description: 'Estimation settings have been updated',
      duration: 2000,
      id: 'settings-saved',
    });
  };

  // Helper function to safely get avatar class from player
  const getAvatarClass = (player: Player | undefined | null) => {
    return player?.avatarClass ?? player?.avatar ?? 'warrior';
  };

  const renderPlayerSprite = (avatarClass: string) => {
    const avatar = AVATAR_CLASSES[avatarClass as keyof typeof AVATAR_CLASSES];
    
    // Delegates to AVATAR_CLASSES registry — monk and all classes resolve correctly
    const getClassIcon = (avatarClass: string): string => {
      return AVATAR_CLASSES[avatarClass as AvatarClass]?.icon ?? '⚔️';
    };

    return (
      <div
        className="w-8 h-8 rounded-lg border-2 flex items-center justify-center text-lg"
        style={{ 
          borderColor: avatar?.color || '#666',
          backgroundColor: `${avatar?.color || '#666'}20`
        }}
        title={avatar?.name || avatarClass}
      >
        {getClassIcon(avatarClass)}
      </div>
    );
  };

  if (!currentLobby) {
    return (
      <div className="retro-container relative overflow-x-hidden">
        <div className="max-w-4xl mx-auto p-4 sm:p-6 relative z-10">
          <RetroCard title="Battle Teams">
            <PlayerListSkeleton count={3} />
          </RetroCard>
        </div>
      </div>
    );
  }

  const gameMode = getGameMode(currentLobby);
  const lobbyCopy = LOBBY_COPY[gameMode];

  // Determine screen shake animation based on intensity
  const shakeAnimation = screenShake > 0 ? `screenShake${screenShake} 0.1s ease-in-out` : 'none';

  // The lobby's screen parts. Every layout arranges these, so state, emits and socket
  // listeners stay in this one component. They are elements, not components: a
  // component declared here would remount its inputs and drop focus on every render.
  const lobbyName = isEditingLobbyName ? (
    <div className="flex items-center justify-center gap-2 mb-2">
      <input
        type="text"
        value={editedLobbyName}
        onChange={(e) => setEditedLobbyName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') saveLobbyName();
          if (e.key === 'Escape') cancelEditingLobbyName();
        }}
        className="retro-input text-2xl font-bold text-center w-64"
        autoFocus
        maxLength={50}
      />
      <button
        type="button"
        onClick={saveLobbyName}
        className="text-green-400 hover:text-green-300 text-xl p-1"
        title="Save"
      >
        ✓
      </button>
      <button
        type="button"
        onClick={cancelEditingLobbyName}
        className="text-red-400 hover:text-red-300 text-xl p-1"
        title="Cancel"
      >
        ✕
      </button>
    </div>
  ) : (
    <h1
      className={`text-3xl font-bold retro-text-glow mb-2 inline-flex items-center justify-center gap-2 ${canEditSettings ? 'cursor-pointer hover:text-blue-300 transition-colors' : ''}`}
      onClick={canEditSettings ? startEditingLobbyName : undefined}
      title={canEditSettings ? 'Click to edit lobby name' : undefined}
    >
      <span>{currentLobby.name}</span>
      {canEditSettings && <span className="text-sm opacity-50">✏️</span>}
    </h1>
  );

  const modeBar = <LobbyGameModeBar />;

  const codeRow = (
    <div className="flex items-center justify-center gap-2">
      <p className="text-gray-400">
        Lobby Code: <span className="retro-text-glow-light text-xl font-mono">{currentLobby.id}</span>
      </p>
      <button
        onClick={copyLobbyCode}
        className="text-gray-400 hover:text-white transition-colors p-1"
        title="Copy lobby code"
      >
        📋
      </button>
    </div>
  );

  const coHostNote = isCoHostViewer && (
    <p className="text-xs text-gray-400 mt-1">
      You are a co-host. You can run the round but not hand off the host role.
    </p>
  );

  const inviteButtons = inviteLink && (
    <>
      <RetroButton size="sm" onClick={copyInviteLink}>
        Copy Invite Link
      </RetroButton>
      <RetroButton
        size="sm"
        variant="secondary"
        onClick={() => setShowQRCode(!showQRCode)}
      >
        {showQRCode ? 'Hide QR Code' : 'Show QR Code'}
      </RetroButton>
    </>
  );

  const renderSettingsDialog = (hideTrigger = false) => (
    <LobbySettingsDialog
      hideTrigger={hideTrigger}
      currentLobby={currentLobby}
      currentPlayer={currentPlayer}
      onTimerUpdate={updateTimerSettings}
      onJiraUpdate={updateJiraSettings}
      onEstimationUpdate={updateEstimationSettings}
      open={showSettingsModal}
      onOpenChange={setShowSettingsModal}
    />
  );

  const copiedNotice = showCopiedNotification && (
    <div className={`
      absolute top-full left-1/2 transform -translate-x-1/2 mt-2 z-50
      bg-green-600 text-white px-3 py-1 rounded-lg text-sm font-medium
      animate-pulse shadow-lg border border-green-500
    `}>
      ✓ Link copied to clipboard!
    </div>
  );

  const renderQrCode = (size = 128, value = inviteLink ?? '') => (
    <div className="space-y-2">
      {/* QR Code for easy mobile sharing */}
      <div className="bg-white p-4 rounded-lg inline-block">
        <QRCode
          value={value}
          size={size}
          level="M"
        />
      </div>
      <div className="text-xs text-gray-500">
        📱 Scan to join
      </div>
    </div>
  );

  const teamList = (
    <>
      {currentLobby.players.length === 0 && (
        <EmptyState
          icon="👥"
          title="No Adventurers Yet"
          message="Share the lobby code to invite your party!"
        />
      )}
      <div
        ref={teamListRef}
        data-player-list
        tabIndex={-1}
        className="space-y-3 overflow-y-auto"
        style={teamListMaxHeight !== undefined ? { maxHeight: teamListMaxHeight } : undefined}
      >
        {Object.entries(TEAM_NAMES).map(([teamKey, teamName]) => {
          const team = teamKey as TeamType;
          const teamPlayers = currentLobby.teams[team] || [];
          const isCurrentTeam = currentPlayer?.team === team;

          return (
            <div
              key={team}
              className={`w-full p-3 text-left rounded border-2 transition-all ${
                isCurrentTeam
                  ? 'border-blue-500 bg-blue-500 bg-opacity-20'
                  : 'border-gray-600 bg-gray-800 hover:border-gray-500 hover:bg-gray-700'
              }`}
            >
              <button
                type="button"
                onClick={() => changeTeam(team)}
                className="w-full text-left"
              >
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <div className={`font-bold text-sm sm:text-base ${isCurrentTeam ? 'text-blue-200' : 'text-white'}`}>
                      {teamName}
                    </div>
                    <div className="text-xs text-gray-400 mt-0.5">
                      {TEAM_DESCRIPTIONS[team]}
                    </div>
                  </div>
                  <div className="text-xs text-gray-400 whitespace-nowrap ml-2">
                    {teamPlayers.length} player{teamPlayers.length !== 1 ? 's' : ''}
                  </div>
                </div>
              </button>

              {/* Player roster: a sibling of the team button so the host menu is never a nested button */}
              {teamPlayers.length > 0 && (
                <div
                  className="flex flex-wrap gap-2 mt-2 pt-2 border-t border-gray-700 cursor-pointer"
                  onClick={() => changeTeam(team)}
                  data-player-list
                  tabIndex={-1}
                >
                  {teamPlayers.map(player => {
                    const offline = !!currentLobby.offlinePlayerIds?.includes(player.id);
                    return (
                      <div
                        key={player.id}
                        className={`flex items-center gap-2 pl-1 pr-2 py-1 rounded-lg text-xs ${
                          player.id === currentPlayer?.id
                            ? 'bg-blue-600 bg-opacity-30 border border-blue-400'
                            : 'bg-gray-700 bg-opacity-50'
                        }`}
                      >
                        <div className={`flex-shrink-0 scale-75 origin-center ${offline ? 'opacity-50' : ''}`}>
                          {renderPlayerSprite(player.avatar)}
                        </div>
                        <div className={`flex flex-col ${offline ? 'min-w-[84px]' : 'min-w-0'}`}>
                          <div className={`flex min-w-0 flex-col ${offline ? 'text-[#b0b0b0]' : ''}`}>
                            <ListedName name={player.name} offline={offline} />
                          </div>
                          {offline && <OfflineLabel />}
                        </div>
                        {player.level > 1 && (
                          <span className="text-amber-400 opacity-75 text-[10px] font-bold ml-0.5">
                            Lv{player.level}
                          </span>
                        )}
                        <RoleBadge playerId={player.id} />
                        {player.isReady && (
                          <span className="text-green-400 text-xs ml-1" aria-label="Ready">
                            ✓
                          </span>
                        )}
                        <PlayerActionsMenu player={player} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );

  const ticketForm = canManageTickets && (
    <div className="mb-4">
      <div className="flex gap-2 mb-2">
        <input
          type="text"
          value={newTicketTitle}
          onChange={(e) => setNewTicketTitle(e.target.value)}
          className="retro-input flex-1"
          placeholder="Add tickets (use commas for multiple: JIRA-123, JIRA-456)..."
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTicket();
            }
          }}
        />
        <RetroButton onClick={addTicket} disabled={!newTicketTitle.trim()}>
          Add
        </RetroButton>
      </div>
      <p className="text-xs text-gray-300 mb-2">
        💡 Tip: Enter multiple tickets separated by commas to add them all at once
      </p>

      {/* Duplicate notification */}
      {duplicateNotification && (
        <div className="bg-yellow-600/20 border border-yellow-500 text-yellow-300 px-3 py-2 rounded-lg text-sm mb-2 animate-pulse">
          ⚠️ {duplicateNotification}
        </div>
      )}
    </div>
  );

  /** The title, linked to Jira when the lobby has a safe base URL (`content` is what it shows). */
  const renderTicketTitle = (linkClass: string, textClass: string, title: string, content: React.ReactNode = title) =>
    isSafeJiraBaseUrl(currentLobby.jiraSettings?.baseUrl) ? (
      <a
        href={`${currentLobby.jiraSettings.baseUrl}${title}`}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        {content}
      </a>
    ) : (
      <span className={textClass}>{content}</span>
    );

  const ticketList = (
    <>
      <div className="space-y-2 mb-4 max-h-[50vh] overflow-y-auto scrollbar-thin scrollbar-track-gray-800 scrollbar-thumb-gray-600 hover:scrollbar-thumb-gray-500">
        {tickets.map((ticket, index) => (
          <div
            key={ticket.id}
            className="bg-gray-800 border border-gray-600 rounded p-3 flex justify-between items-center"
          >
            <div className="flex-1 min-w-0">
              <span className="font-mono text-sm text-blue-400">#{index + 1}</span>
              {renderTicketTitle(
                'ml-2 min-w-0 truncate inline-block max-w-full text-blue-300 hover:text-blue-200 hover:underline',
                'ml-2 min-w-0 truncate inline-block max-w-full',
                ticket.title,
              )}
            </div>
            {canManageTickets && (
              <RetroButton
                size="sm"
                variant="accent"
                onClick={() => removeTicket(ticket.id)}
              >
                Remove
              </RetroButton>
            )}
          </div>
        ))}
      </div>

      {tickets.length === 0 && (
        <p className="text-center text-gray-400 py-8">
          {canManageTickets ? lobbyCopy.hostAddTickets : 'Waiting for host to add tickets...'}
        </p>
      )}
    </>
  );

  const startButton = canRunRound && tickets.length > 0 && (
    <div data-hint-target="lobby-start">
      <RetroButton
        onClick={startBattle}
        className="w-full"
        variant="accent"
      >
        {getStartButtonLabel(gameMode, tickets.length)}
      </RetroButton>
    </div>
  );

  const playerCount = (
    <p className="text-sm text-gray-400">
      Players: {currentLobby.players.length} / 32
    </p>
  );

  const waitingText = !canRunRound && (
    <p className="text-sm text-gray-400 mt-2">
      {lobbyCopy.waitingForHostStart}
    </p>
  );

  const tavernScene = currentLobby?.gamePhase === 'lobby' && (
    <div 
      ref={movementAreaRef}
      // On a phone the scene fills its tab, and nothing in it leaves it.
      className={phone ? 'absolute inset-0 overflow-hidden' : 'fixed inset-0'}
      style={{ zIndex: 1, ...(phone && { animation: reducedAnimations ? 'none' : shakeAnimation }) }}
    >
      {/* Layer 1: Pixel Art Tavern Background (Furthest Back) */}
      <div className="absolute inset-0" style={{ zIndex: 1 }}>
        {/* Clouds Background */}
        <div 
          className="absolute bottom-0 h-full"
          style={{
            height: '500px',
            width: '100%',
            backgroundImage: 'url(/textures/sky.png)',
            backgroundSize: 'contain',
            backgroundPosition: 'center bottom',
            backgroundRepeat: 'repeat-x',
            imageRendering: 'pixelated',
            zIndex: 4,
            bottom: '250px',
            //Fade out at top
            WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0))',
            WebkitMaskRepeat: 'no-repeat',
            WebkitMaskSize: '100% 100%',
            maskImage: 'linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0))',
            maskRepeat: 'no-repeat',
            maskSize: '100% 100%',
            // animation
            animation: 'moveClouds 60s linear infinite',
            opacity: 0.6
          }}
        >
        </div>

        {/* Center Door Section */}
        <div 
          className="absolute bottom-0 left-1/2 transform -translate-x-1/2"
          style={{
            height: '250px',
            width: '375px',
            backgroundImage: 'url(/textures/tavern/center.png)',
            backgroundSize: 'contain',
            backgroundPosition: 'center bottom',
            backgroundRepeat: 'no-repeat',
            imageRendering: 'pixelated',
            zIndex: 5
          }}
        >
        </div>

        {/* Right Background Extension */}
        <div
          className="absolute bottom-0 left-1/2 h-full"
          style={{
            height: '250px',
            width: '100%',
            backgroundImage: 'url(/textures/tavern/repeat.png)',
            backgroundSize: 'contain',
            backgroundPosition: 'center bottom',
            backgroundRepeat: 'repeat-x',
            imageRendering: 'pixelated',
            zIndex: 2
          }}
        >
        </div>

        {/* Left Background Extension (mirrored) */}
        <div
          className="absolute bottom-0 right-1/2 h-full"
          style={{
            height: '250px',
            width: '100%',
            backgroundImage: 'url(/textures/tavern/repeat.png)',
            backgroundSize: 'contain',
            backgroundPosition: 'center bottom',
            backgroundRepeat: 'repeat-x',
            imageRendering: 'pixelated',
            transform: 'scaleX(-1)',
            zIndex: 2
          }}
        >
        </div>

        {/* Minimal Floor Pattern */}
        <div 
          className="absolute bottom-0 left-0 right-0"
          style={{
            height: '5px',
            background: 'repeating-linear-gradient(90deg, #170b01ff 0px, #2d1809ff 4px, #351f15ff 4px, #301f18ff 8px)',
            imageRendering: 'pixelated',
            zIndex: 6
          }}
        />
      </div>

      {/* Layer 2: Particle Lighting Effects */}
      <div className="absolute inset-0" style={{ zIndex: 8, pointerEvents: 'none' }}>
        {/* Purely decorative — a WebGL context failure (unsupported
            browser/GPU, headless test runner) must not take down the
            whole lobby. */}
        <ErrorBoundary fallback={null}>
          <TavernScene isMobile={phone} active={!phone || phoneTab === 'tavern'} />
        </ErrorBoundary>
      </div>

      {/* Layer 3: Player Movement Area */}
      <div className="absolute inset-0" style={{ zIndex: 10, pointerEvents: 'none' }}>

      {/* Dropping Avatars */}
      {droppingAvatars.map(avatar => {
        const elapsed = Date.now() - avatar.startTime;
        const progress = Math.min(elapsed / 1500, 1); // 1.5 second drop
        const dropY = -80 + (progress * 100); // Start above door, drop to bottom
        const bounce = progress > 0.8 ? Math.sin((progress - 0.8) * 20) * 5 : 0;

        return (
          <div
            key={`dropping-${avatar.id}`}
            className="absolute z-10 transition-all duration-100"
            style={{
              left: `${avatar.x}%`,
              bottom: `${-dropY + bounce}px`,
              transform: 'translateX(-50%)',
              opacity: progress < 0.9 ? 1 : 1 - ((progress - 0.9) / 0.1),
              filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.5))'
            }}
          >
            <SpriteRenderer
              avatarClass={avatar.avatar as AvatarClass}
              animation="idle"
              direction="right"
              size={characterSize}
            />
          </div>
        );
      })}

      {/* Afterimages for haste/slow effects */}
      {!reducedAnimations && afterimages.map(img => {
        const player = currentLobby?.players.find(p => p.id === img.playerId);
        if (!player) return null;

        return (
          <div
            key={img.id}
            className="absolute pointer-events-none"
            style={{
              left: `${img.x}px`,
              bottom: `${img.y}px`,
              zIndex: 8,
              opacity: 0,
              animation: 'afterimageFade 300ms linear forwards',
              filter: img.type === 'haste'
                ? 'hue-rotate(90deg) brightness(1.3)'
                : 'hue-rotate(200deg) brightness(0.8)',
              transform: `scaleX(${img.type === 'haste' ? 1.2 : 0.9})`
            }}
          >
            <SpriteRenderer
              avatarClass={getAvatarClass(player)}
              animation="walk"
              direction={myPosition.direction}
              isMoving={true}
              size={characterSize}
            />
          </div>
        );
      })}

      {/* My Player Character */}
      {currentPlayer && (() => {
        const isFlying = flyingPlayers.has(currentPlayer.id);
        const isInvisible = invisiblePlayers.has(currentPlayer.id);
        const isDead = deadPlayers.has(currentPlayer.id);
        let flyRotation = 0;
        if (isFlying && !frozenPlayers.has(currentPlayer.id)) {
          if (keys.has('ArrowUp') || keys.has('KeyW')) flyRotation -= 15;
          if (keys.has('ArrowDown') || keys.has('KeyS')) flyRotation += 15;
          if (keys.has('ArrowLeft') || keys.has('KeyA')) flyRotation -= 8;
          if (keys.has('ArrowRight') || keys.has('KeyD')) flyRotation += 8;
        }
        return (
          <div
            key={currentPlayer.id}
            ref={setLocalAvatarEl}
            className="absolute left-0 bottom-0"
            style={{ zIndex: 10, willChange: 'transform' }}
          >
          <LobbyAvatar
            player={currentPlayer}
            avatarClass={getAvatarClass(currentPlayer)}
            position={{ x: 0, direction: myPosition.direction }}
            jumpHeight={0}
            isMoving={keys.size > 0}
            isJumping={jumpState.isJumping}
            isDead={isDead}
            isFrozen={frozenPlayers.has(currentPlayer.id)}
            isPetrified={petrifiedPlayers.has(currentPlayer.id)}
            isFlying={isFlying}
            isInvisible={isInvisible}
            showInvisibleBadge={true}
            showReadyBadge={false}
            sizeBuff={sizeBuffs[currentPlayer.id]}
            speedBuff={speedBuffs[currentPlayer.id]}
            emote={emotes[currentPlayer.id]}
            magicEffects={magicEffects[currentPlayer.id]?.effects}
            characterSize={characterSize}
            clampName={!phone}
            interactive={true}
            opacity={isInvisible ? 0.5 : 1}
            flyRotation={flyRotation}
            onTap={handleAvatarTap}
            onEmoteComplete={() => {
              setEmotes(prev => {
                const newEmotes = { ...prev };
                delete newEmotes[currentPlayer.id];
                return newEmotes;
              });
            }}
            onMagicEffectComplete={() => {
              setMagicEffects(prev => {
                const newEffects = { ...prev };
                delete newEffects[currentPlayer.id];
                return newEffects;
              });
            }}
          />
          </div>
        );
      })()}

      {/* Other Players */}
      {currentLobby.players
        .filter(player => player.id !== currentPlayer?.id)
        .map((player, index) => {
          // BUGFIX: render remote players even before their first movement.
          // Previously `if (!position) return null` hid any player without a
          // playerPositions entry — which only gets populated by a movement
          // broadcast — so a freshly joined/avatar-selected player was invisible
          // to everyone until they moved. Fall back to a staggered default spawn
          // (local player spawns at x:200) so connected players show immediately;
          // the stagger avoids stacking, and resolves to the real position on
          // their first move.
          const position = playerPositions[player.id] ?? {
            x: spawnSlot(index),
            direction: 'right' as SpriteDirection,
            isMoving: false,
            isJumping: false,
            jumpHeight: 0,
          };

          const isDead = deadPlayers.has(player.id);
          const isInvisible = invisiblePlayers.has(player.id);
          const isFlickering = invisibleFlicker[player.id];
          const playerOpacity = isInvisible ? (isFlickering ? 0.2 : 0) : 1;

          return (
            <div
              key={player.id}
              ref={remote.registerRemoteEl(player.id)}
              className="absolute left-0 bottom-0"
              // No React-owned transform: the remote motion loop places the element on mount
              // and owns it after that, so a flag update can't snap it mid-jump (Review CR-03).
              style={{ zIndex: 9, willChange: 'transform' }}
            >
            <LobbyAvatar
              player={player}
              avatarClass={getAvatarClass(player)}
              position={{ x: 0, direction: position.direction }}
              jumpHeight={0}
              isMoving={position.isMoving}
              isJumping={position.isJumping || false}
              isDead={isDead}
              isFrozen={frozenPlayers.has(player.id)}
              isPetrified={petrifiedPlayers.has(player.id)}
              isFlying={flyingPlayers.has(player.id)}
              isInvisible={isInvisible}
              showInvisibleBadge={false}
              showReadyBadge={true}
              sizeBuff={sizeBuffs[player.id]}
              speedBuff={speedBuffs[player.id]}
              emote={emotes[player.id]}
              magicEffects={magicEffects[player.id]?.effects}
              characterSize={characterSize}
              clampName={!phone}
              interactive={false}
              opacity={playerOpacity}
              pointerEventsDisabled={isInvisible && !isFlickering}
              onEmoteComplete={() => {
                setEmotes(prev => {
                  const newEmotes = { ...prev };
                  delete newEmotes[player.id];
                  return newEmotes;
                });
              }}
              onMagicEffectComplete={() => {
                setMagicEffects(prev => {
                  const newEffects = { ...prev };
                  delete newEffects[player.id];
                  return newEffects;
                });
              }}
            />
            </div>
          );
        })}

      </div>

      {/* Layer 4: Pixel Art Foreground Elements */}
      {/* On a phone it would swallow the tap that makes your own avatar jump. */}
      <div className={phone ? 'absolute inset-0 pointer-events-none' : 'absolute inset-0'} style={{ zIndex: 15 }}>
        {/* Simple pixel art shadows and depth elements */}
        <div
          className="absolute bottom-8 left-1/4 w-16 h-8 opacity-30"
          style={{
            background: 'radial-gradient(ellipse, rgba(0,0,0,0.4) 0%, transparent 70%)',
            imageRendering: 'pixelated'
          }}
        />
        <div
          className="absolute bottom-8 right-1/4 w-20 h-10 opacity-30"
          style={{
            background: 'radial-gradient(ellipse, rgba(0,0,0,0.4) 0%, transparent 70%)',
            imageRendering: 'pixelated'
          }}
        />
      </div>

      {/* Dark Tavern Overlay - triggered by massacre spell */}
      {tavernDarkMode && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            zIndex: 50,
            animation: 'tavernDarkPulse 3s ease-in-out infinite',
          }}
        >
          {/* Ominous text - positioned at bottom of screen */}
          <div className="absolute bottom-32 left-1/2 transform -translate-x-1/2 text-center">
            <div className="text-red-600 text-4xl font-bold animate-pulse" style={{ textShadow: '0 0 20px #ff0000' }}>
              ☠️ AVADA KEDAVRA ☠️
            </div>
            <div className="text-gray-400 text-sm mt-2">The darkness will lift soon...</div>
          </div>
        </div>
      )}

      {/* Chaos Mode Disco Overlay */}
      {chaosMode && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            zIndex: 45,
            animation: 'chaosRainbow 0.5s linear infinite',
          }}
        >
          {/* Disco ball sparkles */}
          <div className="absolute inset-0" style={{ animation: 'discoFlash 0.2s ease-in-out infinite' }}>
            {[...Array(20)].map((_, i) => (
              <div
                key={i}
                className="absolute text-2xl"
                style={{
                  left: `${Math.random() * 100}%`,
                  top: `${Math.random() * 100}%`,
                  animation: `sparkle-twinkle ${0.3 + Math.random() * 0.5}s ease-in-out infinite`,
                  animationDelay: `${Math.random() * 0.5}s`,
                }}
              >
                ✨
              </div>
            ))}
          </div>
          {/* Party text */}
          <div className="absolute bottom-32 left-1/2 transform -translate-x-1/2 text-center">
            <div
              className="text-4xl font-bold"
              style={{
                background: 'linear-gradient(90deg, #ff0000, #ff7f00, #ffff00, #00ff00, #0000ff, #8b00ff)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                textShadow: '0 0 20px rgba(255,255,255,0.5)',
                animation: 'pulse 0.3s ease-in-out infinite',
              }}
            >
              🌈 CHAOS MODE 🌈
            </div>
            <div className="text-white text-lg mt-2" style={{ textShadow: '0 0 10px #fff' }}>
              🎵 💃 🕺 🎶
            </div>
          </div>
        </div>
      )}

      {/* Dragon Attack Animation */}
      {dragonAttack.active && (
        <div
          className="absolute pointer-events-none"
          style={{
            zIndex: 100,
            left: 0,
            bottom: '100px',
            '--target-x': `${dragonAttack.targetX}px`,
            animation: 'dragonFlyAcross 3.5s ease-in-out forwards',
          } as React.CSSProperties}
        >
          <div className="relative">
            {/* Dragon emoji with fire breath */}
            <span className="text-8xl" style={{ filter: 'drop-shadow(0 0 20px rgba(255, 100, 0, 0.8))' }}>
              🐉
            </span>
            {/* Fire trail */}
            <span className="absolute -left-8 top-6 text-4xl animate-pulse">🔥</span>
            <span className="absolute -left-16 top-8 text-3xl animate-pulse" style={{ animationDelay: '0.1s' }}>🔥</span>
          </div>
          {/* "Clever girl" text */}
          <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 whitespace-nowrap">
            <span className="text-orange-400 font-bold text-lg" style={{ textShadow: '0 0 10px #ff6600' }}>
              Clever girl...
            </span>
          </div>
        </div>
      )}
    </div>
  );

  const emoteButton = (
    <button
      onClick={() => setShowEmoteModal(true)}
      className="w-12 h-12 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 shadow-lg flex items-center justify-center text-xl hover:scale-110 active:scale-95 transition-transform touch-manipulation"
      title="Open Emote Menu (E)"
      aria-label="Send emote message"
      style={{
        boxShadow: '0 4px 14px rgba(147, 51, 234, 0.5)',
      }}
    >
      💬
    </button>
  );

  const emoteModal = (
    <EmoteModal
      isOpen={showEmoteModal}
      onClose={() => setShowEmoteModal(false)}
      onSubmit={handleEmoteSubmit}
    />
  );

  if (changingCharacter) return <AvatarSelection onDone={() => setChangingCharacter(false)} />;

  if (phone) {
    const playerTotal = currentLobby.players.length;
    // The server sends its invite link once, to a page that is often not
    // listening yet; this is the same address, so the tab is never without it.
    const joinLink = inviteLink || `${window.location.origin}${invitePath(currentLobby)}`;
    const countsLine = `${playerTotal}/32 players, ${tickets.length} ticket${tickets.length !== 1 ? 's' : ''}`;
    const iconButton =
      'phone-focus phone-tap flex h-11 w-11 shrink-0 items-center justify-center rounded border-2 border-[#333366] bg-[#16213e] text-gray-100';

    const header = isEditingLobbyName ? (
      <div className="flex items-center gap-2 py-1">
        <input
          type="text"
          aria-label="Lobby name"
          value={editedLobbyName}
          onChange={(e) => setEditedLobbyName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') saveLobbyName();
            if (e.key === 'Escape') cancelEditingLobbyName();
          }}
          className="retro-input phone-lobby-name-input min-w-0 flex-1"
          autoFocus
          maxLength={50}
        />
        <button type="button" onClick={saveLobbyName} className={iconButton} aria-label="Save">
          <Check className="h-5 w-5" aria-hidden="true" />
        </button>
        <button type="button" onClick={cancelEditingLobbyName} className={iconButton} aria-label="Cancel">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    ) : (
      <h1 className="phone-lobby-name">
        {canEditSettings ? (
          <button
            type="button"
            onClick={startEditingLobbyName}
            title="Tap to edit lobby name"
            className="phone-focus phone-tap flex h-11 min-w-[44px] max-w-full items-center gap-2"
          >
            <span className="truncate">{currentLobby.name}</span>
            <Pencil className="h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />
          </button>
        ) : (
          <span className="block truncate leading-[44px]">{currentLobby.name}</span>
        )}
      </h1>
    );

    const teamRows = (
      <>
        {playerTotal === 0 && (
          <EmptyState
            icon="👥"
            title="No Adventurers Yet"
            message="Share the lobby code to invite your party!"
          />
        )}
        <div className="space-y-2" data-player-list tabIndex={-1}>
          {Object.entries(TEAM_NAMES).map(([teamKey, teamName]) => {
            const team = teamKey as TeamType;
            const members = currentLobby.teams[team] || [];
            const isCurrentTeam = currentPlayer?.team === team;
            return (
              <div
                key={team}
                className={`rounded border-2 p-2 ${
                  isCurrentTeam ? 'border-blue-500 bg-blue-500/20' : 'border-gray-600 bg-gray-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => changeTeam(team)}
                  aria-pressed={isCurrentTeam}
                  className="phone-focus phone-tap block min-h-[44px] w-full text-left"
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold">{teamName}</span>
                    <span className="whitespace-nowrap text-xs text-gray-300">
                      {members.length} player{members.length !== 1 ? 's' : ''}
                    </span>
                  </span>
                  <span className="mt-1 block text-xs text-gray-300">{TEAM_DESCRIPTIONS[team]}</span>
                </button>
                {members.length > 0 && (
                  <ul className="mt-2 space-y-2 border-t border-gray-700 pt-2" data-player-list tabIndex={-1}>
                    {members.map((player) => {
                      const offline = !!currentLobby.offlinePlayerIds?.includes(player.id);
                      return (
                        <li
                          key={player.id}
                          data-testid="lobby-player-row"
                          className={`flex min-h-[44px] items-center gap-2 rounded pl-1 text-xs ${
                            player.id === currentPlayer?.id ? 'border border-blue-400 bg-blue-600/30' : 'bg-gray-700/50'
                          }`}
                        >
                          <span className={`shrink-0 ${offline ? 'opacity-50' : ''}`}>
                            {renderPlayerSprite(player.avatar)}
                          </span>
                          <span className={`flex flex-1 flex-col ${offline ? 'min-w-[84px]' : 'min-w-0'}`}>
                            <span className={`flex min-w-0 flex-col ${offline ? 'text-[#b0b0b0]' : ''}`}>
                              <ListedName name={player.name} className="max-w-full" offline={offline} />
                            </span>
                            {offline && <OfflineLabel />}
                          </span>
                          {player.level > 1 && (
                            <span className="shrink-0 font-bold text-amber-400">Lv{player.level}</span>
                          )}
                          <span className="shrink-0">
                            <RoleBadge playerId={player.id} compact={offline} />
                          </span>
                          {player.isReady && (
                            <span className="shrink-0 text-green-400" aria-label="Ready">
                              ✓
                            </span>
                          )}
                          <PlayerActionsMenu player={player} className="shrink-0" />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </>
    );

    const party = (
      <div className="space-y-3">
        {(!canRunRound || isCoHostViewer) && (
          <div>
            {waitingText}
            {coHostNote}
          </div>
        )}
        {/* The bar holds the start button, so a starter readies up here. */}
        {canRunRound && currentPlayer && <LobbyReadyButton className="min-h-[44px] w-full" />}
        {modeBar}
        <p className="text-xs text-gray-300">Tap a team to join.</p>
        {teamRows}
      </div>
    );

    const ticketsTab = (
      <div className="space-y-3">
        {canManageTickets && (
          <div className="space-y-2">
            <label htmlFor="phone-add-tickets" className="block text-xs">
              Add tickets
            </label>
            <div className="flex gap-2">
              <input
                id="phone-add-tickets"
                type="text"
                value={newTicketTitle}
                onChange={(e) => setNewTicketTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTicket();
                  }
                }}
                className="retro-input min-w-0 flex-1 text-[16px]"
                placeholder="JIRA-1, JIRA-2"
              />
              <RetroButton size="sm" onClick={addTicket} disabled={!newTicketTitle.trim()}>
                Add
              </RetroButton>
            </div>
            <p className="text-xs text-gray-300">
              💡 Tip: Enter multiple tickets separated by commas to add them all at once
            </p>
            {duplicateNotification && (
              <div role="status" className="break-words rounded-lg border border-yellow-500 bg-yellow-600/20 px-3 py-2 text-xs text-yellow-300">
                ⚠️ {duplicateNotification}
              </div>
            )}
          </div>
        )}
        {tickets.length === 0 ? (
          <p className="py-8 text-center text-xs text-gray-300">
            {canManageTickets ? lobbyCopy.hostAddTickets : 'Waiting for host to add tickets...'}
          </p>
        ) : (
          <ul className="space-y-2">
            {tickets.map((ticket, index) => (
              <li
                key={ticket.id}
                data-testid="lobby-ticket-row"
                className="flex min-h-[44px] items-center gap-2 rounded border border-gray-600 bg-gray-800 p-2 text-xs"
              >
                <span className="shrink-0 text-blue-400">#{index + 1}</span>
                <div className="min-w-0 flex-1">
                  {renderTicketTitle(
                    'phone-focus flex min-h-[44px] items-center text-blue-300 underline',
                    'block',
                    ticket.title,
                    <span className="line-clamp-2 break-all">{ticket.title}</span>,
                  )}
                </div>
                {canManageTickets && (
                  <button
                    type="button"
                    onClick={() => removeTicket(ticket.id)}
                    className={iconButton}
                    aria-label={`Remove ${ticket.title}`}
                  >
                    <Trash2 className="h-5 w-5" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    );

    const invite = (
      <div className="phone-lobby-invite">
        <div className="flex min-w-0 flex-col items-center gap-3">
          <div className="flex items-center gap-2">
            <p className="whitespace-nowrap text-xs text-gray-300">
              Lobby Code: <span className="font-mono text-base text-white">{currentLobby.id}</span>
            </p>
            <button type="button" onClick={copyLobbyCode} className={iconButton} aria-label="Copy lobby code">
              <Copy className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <RetroButton size="sm" onClick={() => copyText(joinLink)}>
            Copy Invite Link
          </RetroButton>
          {showCopiedNotification && (
            <p role="status" className="rounded-lg bg-green-700 px-3 py-1 text-xs text-white">
              ✓ Link copied to clipboard!
            </p>
          )}
          {uncopiedLink && (
            <div role="alert" className="max-w-full space-y-2 text-xs">
              <p>Couldn&apos;t copy. Press and hold the link to copy it.</p>
              <p className="select-all break-all text-blue-300">{uncopiedLink}</p>
            </div>
          )}
        </div>
        <div className="shrink-0">{renderQrCode(160, joinLink)}</div>
      </div>
    );

    const bar = (
      <>
        <ReadyCount className="phone-lobby-ready" />
        {currentPlayer && (
          <button
            type="button"
            onClick={() => setShowEmoteModal(true)}
            className={`${iconButton} !h-12 !w-12`}
            aria-label="Send emote message"
            data-testid="lobby-bar-button"
          >
            <MessageCircle className="h-6 w-6" aria-hidden="true" />
          </button>
        )}
        <NudgeButton compact className="min-h-[48px] min-w-[48px]" />
        {canRunRound ? (
          <div className="min-w-0 flex-1" data-hint-target="lobby-start">
            <RetroButton
              onClick={startBattle}
              disabled={tickets.length === 0}
              className="phone-primary min-h-[48px] w-full !px-2 !py-0 [text-wrap:balance]"
              data-testid="lobby-bar-button"
            >
              {tickets.length > 0 ? getStartButtonLabel(gameMode, tickets.length) : 'Add a ticket first'}
            </RetroButton>
          </div>
        ) : (
          currentPlayer && (
            <div className="min-w-0 flex-1">
              <LobbyReadyButton className="phone-primary min-h-[48px] w-full" />
            </div>
          )
        )}
      </>
    );

    const tavern = (
      <div className="phone-tavern">
        <style>{spectatorStyles}</style>
        <div className="phone-tavern-scene">{tavernScene}</div>
        <div className="phone-tavern-dpad">
          <Dpad gap={8} onKeyDown={handleMobileKeyDown} onKeyUp={handleMobileKeyUp} />
        </div>
        <div className="phone-tavern-jump">
          <ActionPad
            actionButtons={[{ label: 'JUMP', code: 'Space' }]}
            labelClass="text-xs"
            onKeyDown={handleMobileKeyDown}
            onKeyUp={handleMobileKeyUp}
          />
        </div>
      </div>
    );

    return (
      <>
        <PhoneLobby
          tab={phoneTab}
          onTabChange={setPhoneTab}
          header={header}
          countsLine={countsLine}
          party={party}
          tickets={ticketsTab}
          invite={invite}
          tavern={tavern}
          dots={tabDots}
          bar={bar}
          menu={<LobbyMenu onLobbySettings={() => setShowSettingsModal(true)} onChangeCharacter={() => { releaseKeys(); setChangingCharacter(true); }} closeKey={currentLobby.gamePhase} />}
        />
        {canEditSettings && renderSettingsDialog(true)}
        {emoteModal}
      </>
    );
  }

  return (
    <div
      className="retro-container relative"
      style={{ animation: shakeAnimation }}
    >
      <style>{spectatorStyles}</style>
      
      {/* Music Controls (includes the one mute button) - Top Right */}
      <div className="absolute top-4 right-4 z-50 flex items-center gap-2">
        <MusicControls />
      </div>

      {/* 120px is TAVERN_FLOOR_CLEARANCE_PX: scrolled to its end, the page still clears the heroes and their name tags. */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-[120px] relative" style={{ zIndex: 20 }}>
        <div className="text-center mb-6" data-hint-target="lobby-welcome">
          {lobbyName}
          {modeBar}
          {codeRow}
          {coHostNote}
          {(inviteLink || canEditSettings) && (
            <div className="mt-4 space-y-3">
              <div className="relative" data-hint-target="lobby-invite">
                <div className="flex gap-2 justify-center flex-wrap">
                  {inviteButtons}
                  {renderSettingsDialog()}
                </div>
                
                {/* Copy notification */}
                {copiedNotice}
              </div>
              
              {showQRCode && renderQrCode()}
            </div>
          )}
        </div>

        <div className="grid lg:grid-cols-2 gap-4 sm:gap-6">
          {/* Teams Section - Combined team selection and roster */}
          <div className="space-y-4 min-w-0">
            <RetroCard title={lobbyCopy.teamsTitle}>
              <p className="text-sm text-gray-400 mb-4">
                Click a team to join. Your current team is highlighted.
              </p>
              {teamList}
            </RetroCard>
          </div>

          {/* Tickets Section */}
          <div className="min-w-0">
            <RetroCard title={lobbyCopy.ticketsTitle}>
              {ticketForm}
              {ticketList}
              <div data-testid="ready-row" className="my-3 flex flex-wrap items-center justify-center gap-3 empty:hidden">
                <ReadyCount className="text-sm text-gray-300" />
                <NudgeButton />
              </div>
              {/* In the card, not under it: the heroes stand at the bottom of the screen. */}
              <div className="my-3 text-center">
                {playerCount}
                {waitingText}
              </div>
              {startButton}
            </RetroCard>
          </div>
        </div>
      </div>
      
      {/* 4-Layer Tavern Background System */}
      {tavernScene}
      
      {/* Lobby Action Bar - Emote + Ready buttons, low enough to stay under the heroes' name tags */}
      {currentLobby?.gamePhase === 'lobby' && currentPlayer && (
        <div className="fixed bottom-2 left-1/2 -translate-x-1/2 z-40 flex gap-3 items-center">
          {emoteButton}
          <LobbyReadyButton />
        </div>
      )}

      {/* Emote Modal */}
      {emoteModal}
    </div>
  );
}
