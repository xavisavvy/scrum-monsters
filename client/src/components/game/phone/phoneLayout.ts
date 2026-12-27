import { useIsMobile } from '@/hooks/use-is-mobile';

const PREVIEW_KEY = 'scrum-monsters-phone-preview';

function previewOn(): boolean {
  try {
    return window.localStorage.getItem(PREVIEW_KEY) === '1';
  } catch {
    return false; // storage can be blocked
  }
}

/**
 * Whether to draw the new phone layout. While the phone screens are being
 * built they only show in a dev build, on a phone, with
 * localStorage['scrum-monsters-phone-preview'] = '1'.
 *
 * Temporary: 66-21 and 66-26 replace calls to this with useIsMobile() as each
 * screen is switched on, and 66-26 deletes this file.
 */
export function usePhoneLayout(): boolean {
  const isMobile = useIsMobile();
  return isMobile && import.meta.env.DEV && previewOn();
}
