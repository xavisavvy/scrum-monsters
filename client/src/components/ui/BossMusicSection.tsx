import { useState, useEffect } from 'react';
import { useAudio } from '@/lib/stores/useAudio';
import { useGameState } from '@/lib/stores/useGameState';
import { useWebSocket } from '@/lib/stores/useWebSocket';
import { RetroButton } from '@/components/ui/retro-button';
import { SettingsSection } from '@/components/ui/SettingsSection';
import { useCanPerform } from '@/lib/permissions';
import { loadHistory, saveHistory } from '@/lib/utils/musicHistory';
import { fetchYoutubeTitle, isPlaylistUrl, extractVideoId } from '@/lib/utils/youtubeTitle';
import type { MusicHistoryItem } from '@/lib/utils/musicHistory';

/**
 * Host-only custom boss music (YouTube), shown as a section of the Settings
 * popover. It used to sit behind its own "Music Settings" button beside the
 * Settings button (walkthrough feedback 2026-12-15: one menu, not two).
 * Renders nothing for players who may not start YouTube audio.
 */
export function BossMusicSection({ onPlayed, className }: { onPlayed?: () => void; className?: string }) {
  const isYoutubeAudioActive = useAudio((s) => s.isYoutubeAudioActive);
  const socket = useWebSocket((s) => s.socket);
  const isHost = useCanPerform('youtube');
  const hostId = useGameState((s) => s.currentPlayer?.id);

  const [tempUrl, setTempUrl] = useState('');
  const [history, setHistory] = useState<MusicHistoryItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // The section mounts each time the popover opens, so this reloads the history then.
  useEffect(() => {
    if (isHost && hostId) setHistory(loadHistory(hostId));
  }, [isHost, hostId]);

  if (!isHost) return null;

  // The note is only for bare playlist?list=... URLs (no v= param), not for watch?v=...&list=...
  const showPlaylistNote = tempUrl.trim() !== '' && isPlaylistUrl(tempUrl) && extractVideoId(tempUrl) === null;

  const handleSubmit = async () => {
    if (!tempUrl.trim() || !hostId || !socket) return;
    setIsSubmitting(true);
    try {
      const videoId = extractVideoId(tempUrl);
      const title = await fetchYoutubeTitle(tempUrl);
      setHistory(saveHistory(hostId, { url: tempUrl, title, usedAt: Date.now() }));
      // videoId is '' for bare playlist URLs; the server rejects those (accept-only behavior).
      socket.emit('youtube_play', { videoId: videoId ?? '', url: tempUrl });
      onPlayed?.();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SettingsSection title="Custom Boss Music" className={className}>
      {isYoutubeAudioActive && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-green-400">🎵 YouTube audio playing</span>
          <RetroButton
            onClick={() => socket?.emit('youtube_stop')}
            variant="secondary"
            size="sm"
            className="bg-red-600 hover:bg-red-700"
          >
            Stop
          </RetroButton>
        </div>
      )}

      <label className="block text-xs text-gray-300" htmlFor="boss-music-url">
        YouTube video URL
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="boss-music-url"
          type="text"
          value={tempUrl}
          onChange={(e) => setTempUrl(e.target.value)}
          placeholder="Paste a YouTube link"
          className="min-h-[44px] w-full min-w-0 flex-1 rounded border border-gray-600 bg-gray-800 px-3 py-2 text-xs text-white"
        />
        <RetroButton
          onClick={handleSubmit}
          variant="accent"
          size="sm"
          className="shrink-0"
          disabled={!tempUrl.trim() || isSubmitting}
        >
          {isSubmitting ? 'Loading…' : 'Play YouTube Audio'}
        </RetroButton>
      </div>

      {showPlaylistNote && (
        <div className="text-xs text-yellow-400 bg-yellow-900/30 border border-yellow-700/50 rounded px-2 py-1">
          This playlist URL may not play inline — try a direct video URL instead
        </div>
      )}

      {history.length > 0 && (
        <div>
          <div className="text-xs text-gray-400 mb-1">Recent history:</div>
          <div className="game-scroll max-h-32 overflow-y-auto border border-gray-600 rounded bg-gray-900">
            {history.map((item, idx) => (
              <button
                key={`${item.url}-${idx}`}
                type="button"
                onClick={() => setTempUrl(item.url)}
                className="min-h-[44px] w-full text-left px-3 py-2 text-xs text-gray-200 hover:bg-gray-700 truncate border-b border-gray-700 last:border-b-0"
                title={item.url}
              >
                {item.title}
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="text-xs leading-relaxed text-gray-400">Audio will play to completion, then stop automatically.</p>
    </SettingsSection>
  );
}
