import { cva } from "class-variance-authority"

/**
 * Shared layout for Dialog and AlertDialog: a bottom sheet on phones, a centred
 * panel from 640px up. The rest of the shell (heights, colours, landscape) is in
 * styles/overlays.css. Centring uses auto margins, not a translate, so the
 * enter/exit animations own `transform`.
 */
export const overlayPanelVariants = cva(
  "game-overlay fixed inset-x-0 bottom-0 z-[9999] flex w-full flex-col overflow-hidden rounded-t-xl text-white outline-none duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 max-sm:data-[state=closed]:slide-out-to-bottom max-sm:data-[state=open]:slide-in-from-bottom sm:inset-0 sm:m-auto sm:h-fit sm:w-[calc(100vw-2rem)] sm:rounded-lg sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:zoom-in-95",
  {
    variants: {
      size: {
        sm: "sm:max-w-md",
        md: "sm:max-w-xl",
        lg: "sm:max-w-3xl",
        xl: "sm:max-w-5xl",
      },
    },
    defaultVariants: { size: "md" },
  }
)

export const overlayBackdropClass =
  "game-backdrop fixed inset-0 z-[9999] bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"

export const overlayHeaderClass =
  "game-overlay-bar flex shrink-0 flex-col gap-2 border-b-2 border-[--jrpg-panel-border] px-4 py-3 text-left sm:px-6 sm:py-4"

export const overlayBodyClass =
  "game-scroll min-h-0 flex-auto overflow-y-auto px-4 py-4 sm:px-6"

export const overlayFooterClass =
  "game-overlay-bar flex shrink-0 flex-col-reverse gap-3 border-t-2 border-[--jrpg-panel-border] px-4 py-3 sm:flex-row sm:justify-end sm:px-6 sm:py-4"

export const overlayTitleClass =
  "retro-text-glow-light text-sm leading-snug sm:text-base"

export const overlayDescriptionClass =
  "text-xs leading-relaxed text-gray-300"

/** 44px close button, in the top right corner of a panel. */
export const overlayCloseClass =
  "flex h-11 w-11 items-center justify-center rounded text-gray-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffd700]"
