import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';

const EMOTE_MS = 3500;

export interface BattleEmote {
  message: string;
  timestamp: number;
  x: number;
  y: number;
}

interface Options {
  /** Your position in screen pixels, sent along with your emote. */
  getOwnPosition: () => { x: number; y: number };
}

/**
 * Battle emotes by player id, each shown for 3.5 seconds. A player's next emote
 * restarts their time. Call it once, in the battle screen: a second caller would
 * not see the emotes the first one sends.
 *
 * `message` is free text from another client: render it as React text only.
 */
export function useBattleEmotes({ getOwnPosition }: Options) {
  const socket = useWebSocket(s => s.socket);
  const [emotes, setEmotes] = useState<Record<string, BattleEmote>>({});
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);

  const show = useCallback((playerId: string, message: string, x: number, y: number) => {
    setEmotes(prev => ({ ...prev, [playerId]: { message, timestamp: Date.now(), x, y } }));
    const timers = timersRef.current;
    clearTimeout(timers.get(playerId));
    timers.set(
      playerId,
      setTimeout(() => {
        timers.delete(playerId);
        setEmotes(prev => {
          const next = { ...prev };
          delete next[playerId];
          return next;
        });
      }, EMOTE_MS),
    );
  }, []);

  useEffect(() => {
    if (!socket) return;

    const handleBattleEmote = ({ playerId, message, x, y }: {
      playerId: string;
      message: string;
      x: number;
      y: number;
    }) => show(playerId, message, x, y);

    socket.on('battle_emote', handleBattleEmote);
    return () => {
      socket.off('battle_emote', handleBattleEmote);
    };
  }, [socket, show]);

  /** Sends your emote and shows it on your own screen (the server does not echo it). */
  const sendEmote = (message: string) => {
    const currentPlayer = useGameState.getState().currentPlayer;
    if (!currentPlayer) return;
    const { x, y } = getOwnPosition();
    useWebSocket.getState().emit('battle_emote', { message, x, y });
    show(currentPlayer.id, message, x, y);
  };

  return { emotes, sendEmote };
}
