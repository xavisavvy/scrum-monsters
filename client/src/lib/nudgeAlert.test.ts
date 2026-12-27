import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { useAudio } from './stores/useAudio';
import { showNudge } from './nudgeAlert';

vi.mock('sonner', () => ({ toast: vi.fn() }));

describe('showNudge', () => {
  const playHit = vi.fn();
  let hidden = false;
  beforeEach(() => {
    vi.clearAllMocks();
    hidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    useAudio.setState({ playHit });
    document.title = 'ScrumMonsters';
  });
  afterEach(() => vi.restoreAllMocks());

  it('says who is waiting and for what, with one message at a time', () => {
    showNudge({ reason: 'vote', byName: 'Ada' });
    expect(toast).toHaveBeenCalledWith(
      'Ada nudged you',
      expect.objectContaining({ id: 'nudge', description: 'The team is waiting for your vote.' }),
    );
    expect(playHit).toHaveBeenCalledOnce();
    expect(document.title).toBe('ScrumMonsters');
  });

  it('changes the title of a tab in the background, and puts it back when you return', () => {
    hidden = true;
    showNudge({ reason: 'vote', byName: 'Ada' });
    showNudge({ reason: 'ready', byName: 'Ada' });
    expect(document.title).toBe('(!) Are you ready?');
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.title).toBe('ScrumMonsters');
  });
});
