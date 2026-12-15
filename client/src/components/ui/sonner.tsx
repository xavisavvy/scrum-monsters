import { Toaster as Sonner } from "sonner"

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
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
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
          actionButton: "!ml-auto !h-11 !px-3 !bg-amber-600 !text-white font-jrpg",
          cancelButton: "!h-11 !px-3 !bg-gray-700 !text-gray-300 font-jrpg",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
