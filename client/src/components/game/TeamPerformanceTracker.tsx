import type { VoteValue } from '@shared/voteValue';
import { useEffect, useState } from 'react';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';

interface PerformanceMetrics {
  estimationStartTime: number | null;
  teamSubmissions: Record<string, { time: number; score: VoteValue }>;
  consensusTime: number | null;
}

export function TeamPerformanceTracker() {
  const currentPlayer = useGameState(s => s.currentPlayer);
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const currentTicketId = useGameState(s => s.currentLobby?.currentTicket?.id);
  const emit = useWebSocket(s => s.emit);
  const [metrics, setMetrics] = useState<PerformanceMetrics>({
    estimationStartTime: null,
    teamSubmissions: {},
    consensusTime: null
  });

  // Track estimation start time
  useEffect(() => {
    if (gamePhase === 'battle' && !metrics.estimationStartTime) {
      setMetrics(prev => ({
        ...prev,
        estimationStartTime: Date.now()
      }));
    }
  }, [gamePhase, metrics.estimationStartTime]);

  // Track score submissions
  useEffect(() => {
    if (currentPlayer?.hasSubmittedScore && currentPlayer.currentScore !== undefined && currentPlayer.currentScore !== '?') {
      const submissionTime = Date.now();
      const estimationTime = metrics.estimationStartTime
        ? submissionTime - metrics.estimationStartTime
        : 0;

      setMetrics(prev => ({
        ...prev,
        teamSubmissions: {
          ...prev.teamSubmissions,
          [currentPlayer.id]: {
            time: estimationTime,
            score: currentPlayer.currentScore as number
          }
        }
      }));

      // Emit performance data to server
      emit('player_performance', {
        playerId: currentPlayer.id,
        team: currentPlayer.team,
        estimationTime,
        score: currentPlayer.currentScore as number,
        ticketId: currentTicketId
      });
    }
  }, [currentPlayer?.hasSubmittedScore, currentPlayer?.currentScore, metrics.estimationStartTime, emit, currentPlayer?.id, currentPlayer?.team, currentTicketId]);

  // Track consensus time
  useEffect(() => {
    if (gamePhase === 'reveal' && !metrics.consensusTime) {
      setMetrics(prev => ({
        ...prev,
        consensusTime: Date.now()
      }));
    }
  }, [gamePhase, metrics.consensusTime]);

  // Reset metrics when moving to next ticket
  useEffect(() => {
    if (gamePhase === 'lobby' || gamePhase === 'next_level') {
      setMetrics({
        estimationStartTime: null,
        teamSubmissions: {},
        consensusTime: null
      });
    }
  }, [gamePhase]);

  // Hide Live Performance section as requested
  return null;
}