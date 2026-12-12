/**
 * Destinations de navigation principales, dans l'ordre d'affichage de la sidebar.
 *
 * Sans icône : ce module est aussi lu par l'infrastructure (validation de la
 * page d'accueil enregistrée), qui ne doit rien savoir de la présentation. Les
 * icônes sont associées dans `presentation/components/navItems.ts`.
 */
export interface NavRoute {
  to: string
  label: string
  /** La destination n'est disponible que si un fournisseur LLM est configuré. */
  requiresAI?: boolean
  /**
   * Affichée dans la barre de navigation du bas sur mobile. Les autres
   * destinations (et Paramètres) restent dans le menu burger mobile.
   */
  mobileBar?: boolean
}

export const NAV_ROUTES: NavRoute[] = [
  { to: "/planning", label: "Planning", mobileBar: true },
  { to: "/shopping", label: "Courses", mobileBar: true },
  { to: "/recipes", label: "Recettes", mobileBar: true },
  { to: "/batch", label: "Batch cooking" },
  { to: "/suggestions", label: "Suggestions IA", requiresAI: true },
  { to: "/explore", label: "Explorer" },
  { to: "/stats", label: "Statistiques", mobileBar: true },
  { to: "/guests", label: "Invités" },
]

/** Destinations visibles selon que l'IA est configurée ou non. */
export function visibleNavRoutes(isAIEnabled: boolean): NavRoute[] {
  return NAV_ROUTES.filter((route) => !route.requiresAI || isAIEnabled)
}

/** Page d'accueil imposée sur mobile, quelle que soit la préférence (réservée à desktop / tablette). */
export const MOBILE_HOME_PAGE = "/planning"
