import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (f: string) => readFileSync(join(__dirname, f), 'utf-8');
const lobby = read('Lobby.tsx');
const dialog = read('LobbySettingsDialog.tsx');

describe('lobby permission gates (static guard)', () => {
  it('has no isHost permission checks left', () => {
    for (const src of [lobby, dialog]) {
      expect(src).not.toMatch(/currentPlayer\??\.isHost/);
      expect(src).not.toMatch(/const isHost =/);
    }
    expect(dialog).not.toMatch(/isHost/);
  });

  it('wires the badge, menu and co-host hint into Lobby', () => {
    expect(lobby).toContain('<PlayerActionsMenu');
    expect(lobby).toContain('<RoleBadge');
    expect(lobby).toContain('You are a co-host. You can run the round but not hand off the host role.');
    expect(lobby).toContain("useCanPerform('run_round')");
  });

  it('does not nest the actions menu inside the team button', () => {
    const start = lobby.indexOf('key={team}');
    const block = lobby.slice(start, lobby.indexOf('})}', start));
    const re = /<button\b[\s\S]*?<\/button>/g;
    let m: RegExpExecArray | null;
    let buttons = 0;
    while ((m = re.exec(block))) {
      buttons++;
      expect(m[0]).not.toContain('<PlayerActionsMenu');
    }
    expect(buttons).toBeGreaterThan(0);
    expect(block).toContain('<PlayerActionsMenu');
  });
});
