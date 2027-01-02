import { useEffect, useRef } from "react"
import { Toaster as Sonner } from "sonner"
import { useIsMobile } from "@/hooks/use-is-mobile"

type ToasterProps = React.ComponentProps<typeof Sonner>

/**
 * Sonner's own styled-toast CSS uses attribute selectors
 * (`[data-sonner-toast][data-styled=true]`), which outrank a single Tailwind
 * class, so the colours and borders below need `!` to apply at all.
 *
 * The pixel font is wide: an action button beside the text squeezed the
 * description into a ~115px column. The toast now wraps, the text takes the
 * full row next to the icon, and the action button drops to its own row.
 * Action and cancel buttons keep the 44px touch target (UI-SPEC).
 */
/**
 * Phones: top centre over the area a screen marked with `usePhoneToastArea`,
 * else just under the top inset. Inline styles, because Sonner's own CSS places
 * a centred toaster differently above and below 600px (sideways phones are above).
 */
const PHONE_PROPS: ToasterProps = {
  position: "top-center",
  mobileOffset: 0,
  style: {
    // The clear space is the phone combo line (phone/LimitBreak), so toasts sit below it.
    top: "calc(var(--phone-toast-top, calc(var(--safe-top, 0px) + 8px)) + var(--phone-toast-clear, 0px))",
    left: "var(--phone-toast-left, 8px)",
    right: "auto",
    width: "var(--phone-toast-width, calc(100% - 16px))",
    transform: "none",
    "--width": "100%",
  } as React.CSSProperties,
}

const Toaster = ({ ...props }: ToasterProps) => {
  const isMobile = useIsMobile()
  const ref = useRef<HTMLElement>(null)

  // Sonner passes no extra attributes on, so mark its section: the phone layout
  // checks accept toasts over the boss.
  useEffect(() => {
    ref.current?.toggleAttribute("data-over-boss", isMobile)
  }, [isMobile])

  return (
    <Sonner
      ref={ref}
      theme="dark"
      position="top-right"
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast !flex-wrap !bg-gray-900/95 !border-2 !border-amber-500/40 !text-gray-100 font-jrpg shadow-lg shadow-amber-500/10",
          content: "min-w-0 !flex-[1_1_calc(100%-28px)]",
          title: "leading-snug",
          description: "!text-gray-400 font-jrpg text-xs leading-relaxed",
          actionButton: "!ml-auto !h-11 !px-3 !bg-amber-700 !text-white font-jrpg",
          cancelButton: "!h-11 !px-3 !bg-gray-700 !text-gray-300 font-jrpg",
        },
      }}
      {...(isMobile ? PHONE_PROPS : {})}
      {...props}
    />
  )
}

export { Toaster }
