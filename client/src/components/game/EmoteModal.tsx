import React, { useState } from 'react';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RetroButton } from '@/components/ui/retro-button';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { cn } from '@/lib/utils';

interface EmoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (message: string) => void;
}

/** Magic words by kind: [word, colour class]. */
const SPELLS: ReadonlyArray<{ label: string; words: ReadonlyArray<[string, string]>; note?: string }> = [
  {
    label: '✨ Magic words',
    words: [
      ['fire', 'text-cyan-400'],
      ['ice', 'text-blue-400'],
      ['heal', 'text-green-400'],
      ['lightning', 'text-yellow-400'],
      ['magic', 'text-purple-400'],
      ['love', 'text-pink-400'],
      ['confetti', 'text-orange-400'],
    ],
  },
  {
    label: '🎭 State',
    words: [
      ['die', 'text-gray-300'],
      ['revive', 'text-amber-400'],
      ['haste', 'text-lime-400'],
      ['slow', 'text-indigo-400'],
      ['fly', 'text-sky-400'],
    ],
    note: 'Haste stacks 3x.',
  },
  {
    label: '🎯 Target',
    words: [
      ['hold person [name]', 'text-cyan-400'],
      ['freeze [name]', 'text-cyan-400'],
    ],
  },
  {
    label: '💀 AoE',
    words: [
      ['earthbind', 'text-amber-500'],
      ['avada kedavra', 'text-green-500'],
    ],
    note: 'Earthbind kills flyers. Avada kedavra kills all others.',
  },
  {
    label: '👼 Revive all',
    words: [
      ['for the alliance', 'text-yellow-400'],
      ['legends never die', 'text-yellow-400'],
    ],
  },
  {
    label: '🐉 Dragon',
    words: [
      ['clever girl', 'text-orange-400'],
      ['dracarys', 'text-orange-400'],
    ],
    note: 'Eats a random player.',
  },
  {
    label: '✨ Self',
    words: [
      ['dispel magic', 'text-purple-400'],
      ['chaos mode', 'text-pink-400'],
    ],
    note: 'Dispel magic removes all effects. Chaos mode is disco!',
  },
  {
    label: '👻 Stealth',
    words: [['invisibility', 'text-gray-200']],
    note: 'Half opacity for you, invisible to others. Breaks on spell cast or death.',
  },
  {
    label: '📏 Size',
    words: [
      ['enlarge', 'text-orange-400'],
      ['reduce', 'text-blue-400'],
    ],
    note: 'Stacks 3x: grow huge or shrink tiny!',
  },
  {
    label: '🗿 Petrify',
    words: [['petrify [names]', 'text-gray-200']],
    note: 'Turns them to stone. Use dispel to free them.',
  },
];

/** Mounted only while the dialog is open, so each open starts with an empty message. */
function EmoteForm({ onClose, onSubmit }: Pick<EmoteModalProps, 'onClose' | 'onSubmit'>) {
  const [message, setMessage] = useState('');
  const isMobile = useIsMobile();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim()) {
      onSubmit(message.trim());
      onClose();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="game-overlay-bar shrink-0 space-y-3 border-b-2 border-[--jrpg-panel-border] px-4 py-3 sm:px-6"
    >
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <label htmlFor="emote-message">Your Message:</label>
        <span id="emote-count" className="text-gray-400">
          {message.length}/100
          <span className="sr-only"> characters</span>
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          id="emote-message"
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Type a message..."
          maxLength={100}
          autoComplete="off"
          aria-describedby="emote-count"
          // 16px on phones: iOS zooms in on a smaller input.
          className={cn(
            'min-h-[44px] min-w-0 flex-[1_1_100%] rounded border border-gray-600 bg-gray-800 px-3 text-white placeholder-gray-400 focus:border-cyan-400 focus:outline-none sm:flex-1',
            isMobile && 'text-base',
          )}
        />
        <RetroButton type="button" size="sm" onClick={onClose} variant="secondary" className="flex-1 sm:flex-none">
          Cancel
        </RetroButton>
        <RetroButton type="submit" size="sm" disabled={!message.trim()} className="flex-1 sm:flex-none">
          Say It!
        </RetroButton>
      </div>
    </form>
  );
}

export function EmoteModal({ isOpen, onClose, onSubmit }: EmoteModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      {/* A click outside keeps the dialog, so it never throws away a half-typed message. */}
      <DialogContent size="lg" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>💬 Say Something</DialogTitle>
          <DialogDescription className="sr-only">
            Send a message over your character. Some words cast spells.
          </DialogDescription>
        </DialogHeader>
        <EmoteForm onClose={onClose} onSubmit={onSubmit} />
        <DialogBody
          tabIndex={0}
          role="region"
          aria-label="Magic words"
          className="focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#ffd700]"
        >
          <dl className="grid gap-x-6 gap-y-4 text-xs leading-relaxed sm:grid-cols-2">
            {SPELLS.map(({ label, words, note }) => (
              <div key={label} className="min-w-0">
                <dt className="mb-1 text-gray-300">{label}</dt>
                <dd>
                  {words.map(([word, colour], i) => (
                    <React.Fragment key={word}>
                      {i > 0 && ', '}
                      <span className={colour}>{word}</span>
                    </React.Fragment>
                  ))}
                  {note && <div className="text-gray-400">{note}</div>}
                </dd>
              </div>
            ))}
          </dl>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
