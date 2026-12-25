import React, { useState, useEffect } from 'react';
import { useGameState } from '@/lib/stores/useGameState';

/**
 * `inline`: render in the page flow (Simple screen) instead of pinned to the
 * top-left corner, where it covered the ticket card on narrow screens.
 */
export function TimerDisplay({ inline = false }: { inline?: boolean } = {}) {
  const currentTimer = useGameState(s => s.currentLobby?.currentTimer);
  const gamePhase = useGameState(s => s.currentLobby?.gamePhase);
  const timerEnabled = useGameState(s => s.currentLobby?.timerSettings?.enabled);
  const [remainingTime, setRemainingTime] = useState<number | null>(null);
  
  useEffect(() => {
    if (!currentTimer?.isActive || gamePhase !== 'battle') {
      setRemainingTime(null);
      return;
    }
    
    const updateTimer = () => {
      if (!currentTimer) {
        setRemainingTime(null);
        return;
      }
      
      const elapsed = Date.now() - currentTimer.startedAt;
      const remaining = currentTimer.durationMs - elapsed;
      // startedAt is in the future while a new boss is introduced (D-15).
      setRemainingTime(Math.min(currentTimer.durationMs, Math.max(0, remaining)));
    };
    
    // Update immediately
    updateTimer();
    
    // Update every second
    const interval = setInterval(updateTimer, 1000);
    
    return () => clearInterval(interval);
  }, [currentTimer, gamePhase]);
  
  if (!timerEnabled || gamePhase !== 'battle' || remainingTime === null) {
    return null;
  }
  
  const minutes = Math.floor(remainingTime / 60000);
  const seconds = Math.floor((remainingTime % 60000) / 1000);
  const isUrgent = remainingTime < 60000; // Less than 1 minute
  const isCritical = remainingTime < 30000; // Less than 30 seconds
  
  const tone = isCritical
    ? 'bg-red-900 border-red-500 text-red-100 animate-pulse'
    : isUrgent
      ? 'bg-yellow-900 border-yellow-500 text-yellow-100'
      : 'bg-blue-900 border-blue-500 text-blue-100';

  return (
    <div
      data-testid="voting-timer"
      className={`${inline ? 'w-fit' :'fixed top-6 left-6 z-50'} px-4 py-2 rounded-lg border-2 font-mono text-lg font-bold ${tone}`}
      style={inline ? undefined : {
        top: 'calc(1.5rem + env(safe-area-inset-top, 0px))',
        left: 'calc(1.5rem + env(safe-area-inset-left, 0px))'
      }}
    >
      <div className="flex items-center gap-2">
        <span className="text-xl">⏰</span>
        <div>
          <div className="text-xs uppercase opacity-75">Timer</div>
          <div className="leading-none">
            {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
          </div>
        </div>
      </div>
    </div>
  );
}