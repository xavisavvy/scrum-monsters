#!/usr/bin/env node
// ESTM-04 gate: fail if deleted estimation/round/disconnect paths come back, or
// a second vote store appears (D-02). Comment lines are ignored, and a line may
// carry the marker `estimation-gate-ok` to opt out.
//
//   node scripts/ci/check-estimation-dead-paths.mjs
//   ESTIMATION_GATE_SELFTEST=1 node scripts/ci/check-estimation-dead-paths.mjs
//     -> runs two synthetic rules: expects [selftest-hit] reported, exit 1
//        (exit 2 if the expected hit is not found)
import { execFileSync } from "node:child_process";

const MARKER = "estimation-gate-ok";
const NO_TESTS = [":(exclude)*.test.ts", ":(exclude)*.test.tsx", ":(exclude)*.spec.ts"];

const RULES = [
  {
    id: "dead-path",
    pattern:
      "\\b(forceVotingProgression|ForceVotingProgression|forceRevealScores|autoRevealOnTimerExpiry|startVotingPhase|handleVotingTimeout|proceedToNextPhase|timerIntervals)\\b",
    paths: ["server", "shared", "client/src", "specs", ...NO_TESTS],
  },
  {
    id: "gamestate-name",
    pattern:
      "\\b(proceedNextLevel|startTimer|clearTimer|startGame|forceReveal|isPlayerDisconnected|disconnectedPlayers|reconnectTokens|disconnectWatchdog|processDisconnectedPlayers|generateReconnectToken|validateReconnectToken|cleanupExpiredTokens|promoteNewHost|handlePlayerDisconnect|attemptPlayerReconnect|removePlayer|DISCONNECT_GRACE_PERIOD|TOKEN_EXPIRY_TIME|TOKEN_SECRET|votingTimeouts|consensusCountdownIntervals|submitScore|revealScores|checkDiscussionConsensus|completeConsensus|manualAdvancePhase|hostFinalizeEstimate|updateDiscussionVote|createBossFromTickets)\\b",
    paths: ["server/gameState.ts"],
  },
  {
    id: "gamestate-write",
    pattern: "(currentScore|hasSubmittedScore|votingStartedAt|consensusCountdown|currentTimer)\\s*=[^=]",
    paths: ["server/gameState.ts"],
  },
  {
    id: "vote-store",
    pattern: "\\b(syncVotes|votesMap)\\b|votes\\s*[:=]\\s*new Map",
    paths: ["server", "shared", ...NO_TESTS],
  },
];

const SELFTEST_RULES = [
  {
    id: "selftest-hit",
    pattern: "^export class EstimationManager\\b",
    paths: ["server/domains/EstimationManager.ts"],
  },
  {
    id: "selftest-comment",
    pattern: "never import \\.\\./gameState",
    paths: ["server/domains/EstimationManager.ts"],
  },
];

function isComment(path, code) {
  const t = code.trimStart();
  if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return true;
  return /\.ya?ml$/.test(path) && t.startsWith("#");
}

function run(rule) {
  let output = "";
  try {
    output = execFileSync("git", ["grep", "-n", "-I", "-E", rule.pattern, "--", ...rule.paths], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (error) {
    if (error.status === 1) return { raw: 0, hits: [] };
    throw error;
  }
  const lines = output.split(/\r?\n/).filter(Boolean);
  const hits = [];
  for (const line of lines) {
    const m = /^(.*?):(\d+):(.*)$/.exec(line);
    if (!m) continue;
    const [, path, lineNo, code] = m;
    if (isComment(path, code) || code.includes(MARKER)) continue;
    hits.push(`[${rule.id}] ${path}:${lineNo}: ${code.trim()}`);
  }
  return { raw: lines.length, hits };
}

const selftest = process.env.ESTIMATION_GATE_SELFTEST === "1";
const offenders = [];
for (const rule of selftest ? SELFTEST_RULES : RULES) {
  const { raw, hits } = run(rule);
  if (selftest && rule.id === "selftest-hit" && raw === 0) {
    console.error("selftest: expected hit not found");
    process.exit(2);
  }
  offenders.push(...hits);
}

if (offenders.length === 0) {
  console.log("check-estimation-dead-paths: OK");
  process.exit(0);
}
console.error(`Found ${offenders.length} estimation dead-path violation(s):\n`);
for (const o of offenders) console.error(`  ${o}`);
console.error(`\nThese paths were deleted in Phase 53 (ESTM-04). Use EstimationManager instead.`);
process.exit(1);
