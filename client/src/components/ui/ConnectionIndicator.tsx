import React from 'react';
import { Wifi, WifiOff, RotateCcw, AlertTriangle } from 'lucide-react';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { usePublishPillProblem } from '@/lib/hooks/usePillBar';

export function ConnectionIndicator() {
  const { isConnected, reconnection } = useWebSocket();

  const connectionState =
    isConnected && reconnection.status === 'connected'
      ? 'connected'
      : reconnection.status === 'reconnecting'
        ? 'reconnecting'
        : reconnection.status === 'failed'
          ? 'failed'
          : 'issues';

  const isMobile = useIsMobile();
  usePublishPillProblem(isMobile && connectionState !== 'connected');

  const getIndicatorProps = () => {
    // Phase 45 follow-up: bumped backgrounds from -600 to -700 so the
    // 9pt text-*-100 inside the pill clears the WCAG AA 4.5:1 contrast
    // threshold. The -600 + -100 combos were ~3:1 and tripped the
    // landing-page axe scan (e2e/a11y/lobby.a11y.spec.ts).
    if (isConnected && reconnection.status === 'connected') {
      return {
        icon: <Wifi className="w-3 h-3" />,
        title: 'Connected',
        className: 'bg-green-700 text-green-100 border-green-400',
        pulse: false
      };
    }

    switch (reconnection.status) {
      case 'reconnecting':
        return {
          icon: <RotateCcw className="w-3 h-3 animate-spin" />,
          title: `Reconnecting... (${reconnection.attempt}/${reconnection.maxAttempts})`,
          className: 'bg-yellow-700 text-yellow-100 border-yellow-400',
          pulse: true
        };

      case 'failed':
        return {
          icon: <WifiOff className="w-3 h-3" />,
          title: 'Connection Failed',
          className: 'bg-red-700 text-red-100 border-red-400',
          pulse: false
        };

      default:
        return {
          icon: <AlertTriangle className="w-3 h-3" />,
          title: 'Connection Issues',
          className: 'bg-orange-700 text-orange-100 border-orange-400',
          pulse: false
        };
    }
  };

  const { icon, title, className, pulse } = getIndicatorProps();

  // Phones: nothing while all is well, else only the icon at the bar's right end.
  if (isMobile) {
    if (connectionState === 'connected') return null;
    return (
      <div
        role="status"
        aria-label={title}
        title={title}
        data-connection-state={connectionState}
        className={`fixed z-40 flex h-11 w-11 items-center justify-center rounded-md border shadow-lg [&>svg]:h-5 [&>svg]:w-5 ${className} ${pulse ? 'animate-pulse' : ''}`}
        style={{
          right: 'calc(var(--safe-right, 0px) + 4px)',
          // Centred in the bar above the bottom inset, when a bar publishes its height.
          bottom: 'calc((var(--end-screen-bar-h, 2rem) + var(--safe-bottom, 0px)) / 2)',
          transform: 'translateY(var(--end-screen-pill-shift, 0px))',
        }}
      >
        {icon}
      </div>
    );
  }

  return (
    <div
      className="fixed right-4 z-40"
      data-connection-state={connectionState}
      // On an end screen the shell publishes its action bar's height: the pill
      // is centred in the bar, in room the bar keeps free for it. Elsewhere it
      // sits 1rem from the bottom (2rem / 2, no shift).
      style={{
        bottom: 'calc(var(--end-screen-bar-h, 2rem) / 2)',
        transform: 'translateY(var(--end-screen-pill-shift, 0px))',
      }}
    >
      <div
        className={`
          flex items-center gap-2 px-2 py-1 rounded-md border text-xs font-medium
          ${className}
          ${pulse ? 'animate-pulse' : ''}
          transition-all duration-300
          shadow-lg backdrop-blur-sm
        `}
        title={title}
      >
        {icon}
        <span className="hidden sm:inline">
          {isConnected && reconnection.status === 'connected' ? 'Online' : 
           reconnection.status === 'reconnecting' ? 'Reconnecting' :
           reconnection.status === 'failed' ? 'Offline' : 'Issues'}
        </span>
      </div>
    </div>
  );
}