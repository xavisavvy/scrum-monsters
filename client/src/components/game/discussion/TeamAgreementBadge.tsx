import type { ConsensusTeam, TeamAgreement } from '@shared/teamConsensus';

const TEAM_NAMES: Record<ConsensusTeam, string> = { developers: 'Developers', qa: 'QA' };

function badgeText(agreement: TeamAgreement): string {
  switch (agreement.status) {
    case 'agreed':
      return `Agreed: ${agreement.value}`;
    case 'split':
      return 'Split';
    case 'unsure':
      return 'All unsure';
    default:
      return 'No votes';
  }
}

const STYLES: Record<string, string> = {
  agreed: 'bg-green-900/50 border-green-500/30 text-green-300',
  split: 'bg-orange-900/50 border-orange-500/30 text-orange-300',
  unsure: 'bg-gray-800/50 border-gray-600/30 text-gray-400',
  skipped: 'bg-gray-800/50 border-gray-600/30 text-gray-400',
};

/** Text badge for a team's agreement status (D-14). Colour is never the only signal. */
export function TeamAgreementBadge({
  team,
  agreement,
}: {
  team: ConsensusTeam;
  agreement: TeamAgreement;
}) {
  if (agreement.status === 'absent') return null;
  const text = badgeText(agreement);
  return (
    <span
      data-testid={`agreement-badge-${team}`}
      aria-label={`${TEAM_NAMES[team]}: ${text}`}
      className={`text-xs font-bold px-2 py-1 rounded border ${STYLES[agreement.status]}`}
    >
      {text}
    </span>
  );
}
