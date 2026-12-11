import { useWebSocket } from '@/lib/stores/useWebSocket';

/**
 * Dev-only buttons that ask the server to raise the current class to a mastery tier.
 * Renders nothing in production builds; the server refuses the event there too.
 */
export function DevClassXPGrant() {
  const { emit } = useWebSocket();

  if (!import.meta.env.DEV) return null;

  const grant = (tier: 'Expert' | 'Master') => emit('dev_grant_class_xp', { tier });
  const cls =
    'px-2 py-1 text-xs border border-dashed border-gray-500 text-gray-400 rounded hover:text-gray-200';

  return (
    <div className="flex gap-1" data-no-shoot>
      <button
        type="button"
        data-testid="dev-grant-expert"
        className={cls}
        title="Dev only: grant your current class XP up to this mastery tier"
        onClick={() => grant('Expert')}
      >
        DEV: Expert
      </button>
      <button
        type="button"
        data-testid="dev-grant-master"
        className={cls}
        title="Dev only: grant your current class XP up to this mastery tier"
        onClick={() => grant('Master')}
      >
        DEV: Master
      </button>
    </div>
  );
}
