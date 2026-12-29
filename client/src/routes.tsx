import { createBrowserRouter, redirect, replace } from 'react-router';
import App from './App';
import LandingRoute from './pages/LandingRoute';
import AboutRoute from './pages/AboutRoute';
import FeaturesRoute from './pages/FeaturesRoute';
import PricingRoute from './pages/PricingRoute';
import SupportRoute from './pages/SupportRoute';
import MenuPage from './pages/MenuPage';
import GamePage from './pages/GamePage';
import RoomPage from './pages/RoomPage';

/**
 * Friendly fallback shown when React Router catches an error from a route
 * loader/element. Most commonly fires after a deploy when a stale tab
 * tries to lazy-load a chunk hash that no longer exists; main.tsx has a
 * `vite:preloadError` listener that auto-reloads once, but if a second
 * attempt also fails we render this instead of the default "Hey
 * developer 👋" Router error screen.
 */
function RouteErrorFallback() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#0f0a1f',
        color: '#fff',
        fontFamily: 'monospace',
        padding: '2rem',
        textAlign: 'center',
      }}
    >
      <div style={{ maxWidth: 480 }}>
        <h1 style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>
          Scrum Monsters was updated
        </h1>
        <p style={{ marginBottom: '1.5rem', opacity: 0.85 }}>
          A new version is available. Reload to continue.
        </p>
        <button
          type="button"
          onClick={() => {
            sessionStorage.removeItem('scrum-monsters:chunk-reload-attempted');
            window.location.reload();
          }}
          style={{
            padding: '0.75rem 1.5rem',
            background: '#7c3aed',
            color: '#fff',
            border: 'none',
            borderRadius: '0.375rem',
            cursor: 'pointer',
            fontSize: '1rem',
            fontFamily: 'inherit',
          }}
        >
          Reload
        </button>
      </div>
    </div>
  );
}

/**
 * Central route definitions using React Router v7 (declarative mode)
 * Clean URLs without hash fragments, proper browser history support
 */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    errorElement: <RouteErrorFallback />,
    children: [
      {
        index: true,
        loader: ({ request }) => {
          // Handle legacy query params and redirect to clean URLs
          const url = new URL(request.url);
          const join = url.searchParams.get('join');
          const room = url.searchParams.get('room');
          const game = url.searchParams.get('game');
          const page = url.searchParams.get('page');

          if (join) return replace(`/game/${join.toUpperCase()}`);
          if (room) return replace(`/room/${room}`);
          if (game === 'menu') return replace('/play');
          if (page === 'about') return replace('/about');
          if (page === 'features') return replace('/features');
          if (page === 'pricing') return replace('/pricing');
          if (page === 'support') return replace('/support');

          return null;
        },
        element: <LandingRoute />,
      },
      {
        path: 'about',
        element: <AboutRoute />,
      },
      {
        path: 'features',
        element: <FeaturesRoute />,
      },
      {
        path: 'pricing',
        element: <PricingRoute />,
      },
      {
        path: 'support',
        element: <SupportRoute />,
      },
      {
        path: 'play',
        element: <MenuPage />,
      },
      {
        // Shareable quick-join URL: /join/CODE → /game/CODE. The server sends the
        // page itself here, so chat apps find the invite's preview tags.
        // replace(), not redirect(): that adds a history entry, and Back would
        // land on this address and be forwarded again.
        path: 'join/:lobbyId',
        loader: ({ params }) => {
          const code = params.lobbyId ?? '';
          return replace(/^[A-Z0-9]{6}$/i.test(code) ? `/game/${code.toUpperCase()}` : '/?error=invalid-invite');
        },
      },
      {
        path: 'game/:lobbyId',
        element: <GamePage />,
      },
      {
        path: 'room/:roomId',
        loader: ({ params }) => {
          const room = params.roomId ?? '';
          if (!/^[A-Z0-9-]{3,30}$/i.test(room)) return replace('/?error=invalid-room-id');
          const lower = room.toLowerCase();
          return room === lower ? null : replace(`/room/${lower}`);
        },
        element: <RoomPage />,
      },
      {
        path: '*',
        loader: () => redirect('/'),
      },
    ],
  },
]);
