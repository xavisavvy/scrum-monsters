/**
 * Jira base URL safety check, shared by the server schema and every client
 * site that turns the lobby's Jira base URL into a link (WR-03).
 *
 * Only absolute http(s) URLs are allowed, so a host can never make other
 * players render a `javascript:` or `data:` link.
 */
export function isSafeJiraBaseUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false;
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}
