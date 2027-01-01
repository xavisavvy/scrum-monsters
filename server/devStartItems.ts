/**
 * Local-only starting items (Phase 60): DEV_START_ITEMS=bomb:3,cleanse:1 tops every
 * player up to those counts when a battle starts. Item drops are random, and browser
 * checks need a chosen item on demand.
 *
 * The environment check here is the security boundary. The value comes from the
 * server's environment only; no client message reaches it.
 */

import { ITEM_DEFINITIONS, MAX_ITEMS_PER_TYPE, type ItemType } from '../shared/itemTypes.js';
import { gameLogger } from './logger.js';

export interface StartItemsEnv {
  NODE_ENV?: string;
  DEV_START_ITEMS?: string;
}

export type StartItems = Partial<Record<ItemType, number>>;

/**
 * Allowlist, not denylist: an unset or unexpected NODE_ENV on a deployed
 * server must fail closed.
 */
function isGrantAllowed(nodeEnv: string | undefined): boolean {
  return nodeEnv === 'development' || nodeEnv === 'test';
}

/** "item:count" entries; anything else is listed in `ignored`. */
function parse(value: string): { items: StartItems; ignored: string[] } {
  const items: StartItems = {};
  const ignored: string[] = [];
  for (const raw of value.split(',')) {
    const entry = raw.trim();
    const [name, count, ...rest] = entry.split(':');
    const n = Number(count);
    if (
      rest.length === 0 &&
      // Own properties only: "__proto__" and "toString" are not items.
      Object.prototype.hasOwnProperty.call(ITEM_DEFINITIONS, name) &&
      Number.isInteger(n) && n >= 1 && n <= MAX_ITEMS_PER_TYPE
    ) {
      items[name as ItemType] = n;
    } else {
      ignored.push(entry);
    }
  }
  return { items, ignored };
}

export function getStartItems(env: StartItemsEnv): StartItems | null {
  const value = env.DEV_START_ITEMS;
  if (!isGrantAllowed(env.NODE_ENV) || !value) return null;
  const { items } = parse(value);
  return Object.keys(items).length > 0 ? items : null;
}

/** Values already logged. */
const logged = new Set<string>();

/** getStartItems, plus one log line per value for what is granted and one for what is left out. */
export function resolveStartItems(env: StartItemsEnv): StartItems | null {
  const items = getStartItems(env);
  const value = env.DEV_START_ITEMS;
  if (!isGrantAllowed(env.NODE_ENV) || !value || logged.has(value)) return items;

  logged.add(value);
  if (items) gameLogger.info({ items }, 'DEV_START_ITEMS is granting items at every battle');
  const { ignored } = parse(value);
  if (ignored.length > 0) gameLogger.warn({ ignored }, 'DEV_START_ITEMS has entries that are not item:1-5; ignoring them');
  return items;
}
