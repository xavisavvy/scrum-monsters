/**
 * k6 WebSocket Game Flow Load Test
 *
 * Simulates full game flow with 100 concurrent WebSocket connections:
 * connect → create lobby → join team and add ticket → start battle → vote → reveal
 *
 * Tests real-time responsiveness with stricter latency requirements (p95 < 100ms in prod)
 */

import ws from 'k6/ws';
import { check } from 'k6';
import {
  performHandshake,
  emitEvent,
  parseMessage,
  sendPong,
  getSocketUrl
} from '../utils/socketio.js';
import { getWsThresholds } from '../utils/thresholds.js';

export const options = {
  scenarios: {
    game_flow: {
      // Ramped, not all at once: each player starts a whole battle on connecting,
      // so 100 in the same instant would measure queueing, not connect time.
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '5s', target: 100 },
        { duration: '30s', target: 100 },
      ],
      gracefulStop: '30s', // Let the last 28s sessions finish
    },
  },
  thresholds: getWsThresholds(__ENV.ENVIRONMENT || 'ci'),
};

const VOTE_OPTIONS = [1, 2, 3, 5, 8, 13, 21];

export default function () {
  const url = getSocketUrl();
  const lobbyName = `LoadTest-${__VU}-${Date.now()}`;
  const playerName = `Player-${__VU}`;

  const res = ws.connect(url, function (socket) {
    let _lobbyCreated = false;
    let _battleStarted = false;

    socket.on('open', function () {
      performHandshake(socket);
    });

    socket.on('message', function (msg) {
      const parsed = parseMessage(msg);

      if (parsed.type === 'ping') {
        sendPong(socket);
      }

      if (parsed.type === 'connect') {
        emitEvent(socket, 'create_lobby', {
          lobbyName,
          hostName: playerName,
        });
      }

      if (parsed.type === 'event') {
        if (parsed.eventName === 'lobby_created') {
          _lobbyCreated = true;
          check(parsed.data, {
            'lobby has id': (d) => d.lobby && d.lobby.id,
          });

          // Start battle (the server requires a voter and at least one ticket;
          // new hosts are spectators)
          emitEvent(socket, 'change_own_team', { team: 'developers' });
          emitEvent(socket, 'add_tickets', {
            tickets: [{ id: `LOAD-${__VU}`, title: 'Load test ticket', description: '' }],
          });
          emitEvent(socket, 'start_battle');
        }

        if (parsed.eventName === 'battle_started') {
          _battleStarted = true;
          check(parsed.data, {
            'battle has boss': (d) => d.boss && d.boss.id,
          });

          // Submit random vote
          const vote = VOTE_OPTIONS[Math.floor(Math.random() * VOTE_OPTIONS.length)];
          emitEvent(socket, 'submit_score', { score: vote });
        }

        if (parsed.eventName === 'estimation:votes_revealed') {
          check(parsed.data, {
            'has revealed votes': (d) => Object.keys(d.votes).length > 0,
          });
        }
      }
    });

    socket.setTimeout(function () {
      socket.close();
    }, 28000); // Close before 30s to capture clean metrics
  });

  check(res, {
    'websocket connected': (r) => r && r.status === 101,
  });
}
