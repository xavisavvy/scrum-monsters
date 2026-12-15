import { describe, it, expect } from 'vitest';
import { detectMagicWords } from '@/lib/utils/magicWords';

describe('client magicWords re-export', () => {
  it('still exposes detectMagicWords through the client path', () => {
    expect(detectMagicWords('haste @bob')).toContain('haste');
  });
});
