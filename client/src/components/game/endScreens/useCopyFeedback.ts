import { useCallback, useEffect, useRef, useState } from 'react';

export const COPY_FEEDBACK_MS = 2000;
export const COPY_FAILED_MESSAGE =
  "Couldn't copy results. Select the text manually or try again.";

/** Clipboard copy with a short "copied" window, a failure flag and unmount cleanup. */
export function useCopyFeedback(): {
  copied: boolean;
  failed: boolean;
  copy: (text: string) => Promise<void>;
} {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, []);

  const copy = useCallback(async (text: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(text);
      if (!mountedRef.current) return;
      setFailed(false);
      setCopied(true);
      if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null;
        if (mountedRef.current) setCopied(false);
      }, COPY_FEEDBACK_MS);
    } catch (err) {
      console.error('Failed to copy to clipboard:', err);
      if (!mountedRef.current) return;
      setCopied(false);
      setFailed(true);
    }
  }, []);

  return { copied, failed, copy };
}
