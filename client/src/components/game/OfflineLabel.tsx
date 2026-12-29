/** The line under an offline player's name (Phase 64 D-07). Callers decide when to show it. */
export function OfflineLabel() {
  return (
    <span className="block whitespace-nowrap text-xs font-normal leading-4 text-[color:var(--jrpg-text-secondary)]">
      Offline
    </span>
  );
}
