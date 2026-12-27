import { useEffect, useRef, type ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PHONE_PILL_PADDING, usePillBar } from '@/lib/hooks/usePillBar';
import { usePhoneToastArea } from '@/lib/hooks/usePhoneToastArea';
import './phone-lobby.css';

export type LobbyTabId = 'party' | 'tickets' | 'invite' | 'tavern';

const TABS: ReadonlyArray<{ id: LobbyTabId; label: string }> = [
  { id: 'party', label: 'Party' },
  { id: 'tickets', label: 'Tickets' },
  { id: 'invite', label: 'Invite' },
  { id: 'tavern', label: 'Tavern' },
];

interface PhoneLobbyProps {
  tab: LobbyTabId;
  onTabChange: (tab: LobbyTabId) => void;
  header: ReactNode;
  countsLine: ReactNode;
  party: ReactNode;
  tickets: ReactNode;
  invite: ReactNode;
  /** Without it there is no Tavern tab. */
  tavern?: ReactNode;
  bar: ReactNode;
  menu: ReactNode;
  /** Tabs with changes not seen yet. */
  dots?: ReadonlySet<LobbyTabId>;
}

/**
 * The phone lobby's frame (D-17, D-18): header, tabs, one scrolling area and a
 * fixed bar. It owns no game state; Lobby.tsx passes in the parts.
 */
export function PhoneLobby({
  tab,
  onTabChange,
  header,
  countsLine,
  party,
  tickets,
  invite,
  tavern,
  bar,
  menu,
  dots,
}: PhoneLobbyProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  usePillBar(barRef);
  usePhoneToastArea(contentRef);

  // The tabs share one scroll area: each opens at its top.
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [tab]);

  const panels: Record<Exclude<LobbyTabId, 'tavern'>, ReactNode> = { party, tickets, invite };
  const shown = TABS.filter(({ id }) => id !== 'tavern' || tavern !== undefined);

  return (
    <div className="phone-lobby" data-phone-shell="">
      <Tabs
        value={tab}
        onValueChange={(value) => onTabChange(value as LobbyTabId)}
        className="phone-lobby-grid"
      >
        <header className="phone-lobby-header" data-hint-target="lobby-welcome">
          {header}
          <div className="phone-lobby-counts">{countsLine}</div>
        </header>
        <div className="phone-lobby-menu">{menu}</div>
        <TabsList className="phone-lobby-tabs" aria-label="Lobby">
          {shown.map(({ id, label }) => (
            // `relative` holds the change dot in the top right corner (66-21).
            <TabsTrigger
              key={id}
              value={id}
              className="phone-lobby-tab phone-focus phone-tap relative"
              data-testid="lobby-tab"
              data-hint-target={id === 'invite' ? 'lobby-invite' : undefined}
            >
              {label}
              {id !== tab && dots?.has(id) && (
                <>
                  <span className="phone-lobby-dot" aria-hidden="true" />
                  <span className="sr-only">new changes</span>
                </>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* The tavern is always mounted and keeps its size: avatar positions are
            scaled from its width, so it is hidden with visibility, never display. */}
        {tavern !== undefined && (
          <TabsContent
            value="tavern"
            forceMount
            className="phone-lobby-tavern mt-0"
            style={{ visibility: tab === 'tavern' ? 'visible' : 'hidden' }}
            inert={tab !== 'tavern'}
          >
            {tavern}
          </TabsContent>
        )}
        <div ref={contentRef} className="phone-lobby-content">
          {shown.filter(({ id }) => id !== 'tavern').map(({ id }) => (
            <TabsContent key={id} value={id} className="mt-0">
              {id === 'party' && <div className="phone-lobby-party-counts">{countsLine}</div>}
              {panels[id as Exclude<LobbyTabId, 'tavern'>]}
            </TabsContent>
          ))}
        </div>
        {/* The outer box paints into the safe areas; the marked one stays inside them. */}
        <div ref={barRef} className="phone-bar phone-lobby-bar" style={PHONE_PILL_PADDING}>
          <div className="phone-lobby-bar-row" data-testid="phone-bar">
            {bar}
          </div>
        </div>
      </Tabs>
    </div>
  );
}
