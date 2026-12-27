import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// WR-03: every legacy site that turns the lobby's Jira base URL into a link
// must gate it on isSafeJiraBaseUrl (shared with the server schema).
describe('legacy Jira links are guarded', () => {
  it.each(['Discussion.tsx', 'Lobby.tsx', 'ScoreSubmission.tsx', 'phone/TicketDetails.tsx'])('%s', file => {
    const src = readFileSync(join(__dirname, file), 'utf8');
    const hrefs = src.match(/href=\{`\$\{(?:currentLobby\.jiraSettings\.baseUrl|jiraBaseUrl)\}/g) ?? [];
    const guards = src.match(/isSafeJiraBaseUrl\((?:currentLobby\.jiraSettings\?\.baseUrl|jiraBaseUrl)\)/g) ?? [];
    expect(hrefs.length).toBeGreaterThan(0);
    expect(guards.length).toBe(hrefs.length);
    expect(src).not.toMatch(/\{currentLobby\.jiraSettings\?\.baseUrl \? \(/);
    expect(src).toMatch(/import \{ isSafeJiraBaseUrl \} from '@shared\/jiraUrl';/);
  });
});
