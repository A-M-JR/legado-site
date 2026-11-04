import * as React from "react"

const MOBILE_BREAKPOINT = 768

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined)

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT)
    }
    // iPhone com iOS 13 ou anterior só tem addListener (sem addEventListener) e quebrava a tela.
    if (mql.addEventListener) mql.addEventListener("change", onChange)
    else mql.addListener(onChange)
    setIsMobile(window.innerWidth < MOBILE_BREAKPOINT)
    return () => {
      if (mql.removeEventListener) mql.removeEventListener("change", onChange)
      else mql.removeListener(onChange)
    }
  }, [])

  return !!isMobile
}
