/**
 * « Mobile » = sous le breakpoint `md` de Tailwind (48rem = 768px), celui qui
 * bascule le planning entre cartes (mobile) et tableau (tablette, desktop).
 */
export const MOBILE_MEDIA_QUERY = "(max-width: 767.98px)"

export function isMobileViewport(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia(MOBILE_MEDIA_QUERY).matches
}
