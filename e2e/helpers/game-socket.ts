/** For page.routeWebSocket: the game's own Socket.IO connection and nothing else. */
export const isGameSocket = (url: URL): boolean => url.pathname.startsWith("/socket.io/");
