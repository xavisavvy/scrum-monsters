import * as React from "react"

const MOBILE_BREAKPOINT = 768

// A device is treated as "mobile" when EITHER:
//   - the viewport is narrow (portrait phones / narrow desktop windows), OR
//   - it's a touch device in a short viewport (landscape phones).
// The second clause fixes landscape phones: their long edge exceeds the width
// breakpoint, so a width-only check misclassified them as desktop and hid the
// touch D-pad.
export const MOBILE_QUERY =
  `(max-width: ${MOBILE_BREAKPOINT - 1}px), (pointer: coarse) and (max-height: 600px)`

export function useIsMobile() {
  // Read on the first render: phones and desktop mount different screens, and one
  // wrong frame would mount the desktop controller on a phone.
  const [isMobile, setIsMobile] = React.useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia(MOBILE_QUERY).matches
  )

  React.useEffect(() => {
    const mql = window.matchMedia(MOBILE_QUERY)
    const onChange = () => setIsMobile(mql.matches)
    mql.addEventListener("change", onChange)
    setIsMobile(mql.matches)
    return () => mql.removeEventListener("change", onChange)
  }, [])

  return isMobile
}
