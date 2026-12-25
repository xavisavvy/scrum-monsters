import { useRef } from "react"

interface FocusHandlers {
  onOpenAutoFocus?: (event: Event) => void
  onCloseAutoFocus?: (event: Event) => void
}

/**
 * Return focus to whatever had it when a dialog opened. Radix only returns it to
 * a DialogTrigger, and most dialogs here are opened from state (a key press, a
 * store flag) without one, which would drop focus on the page body.
 */
export function useReturnFocus({ onOpenAutoFocus, onCloseAutoFocus }: FocusHandlers): Required<FocusHandlers> {
  const openerRef = useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus: (event) => {
      // Radix sends this before it moves focus into the dialog.
      const active = document.activeElement
      openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null
      onOpenAutoFocus?.(event)
    },
    onCloseAutoFocus: (event) => {
      onCloseAutoFocus?.(event)
      if (event.defaultPrevented || !openerRef.current?.isConnected) return
      event.preventDefault()
      openerRef.current.focus({ preventScroll: true })
    },
  }
}
