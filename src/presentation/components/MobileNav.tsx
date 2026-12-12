import { useState } from "react"
import { NavLink } from "react-router-dom"
import { ExternalLink, Menu, Settings, X } from "lucide-react"
import { cn } from "../../lib/utils.ts"
import { getEnv } from "../../shared/utils/env.ts"
import { llmConfigService } from "../../infrastructure/llm/LLMConfigService.ts"
import { visibleNavItems } from "./navItems.ts"

const SHORT_LABELS: Record<string, string> = { "/stats": "Stats" }

const allItems = visibleNavItems(llmConfigService.isConfigured())
const barItems = allItems.filter((item) => item.mobileBar)

/**
 * Navigation mobile (sous `md`) : barre du bas réduite aux destinations
 * principales + menu burger qui liste tout (Suggestions IA, Explorer,
 * Paramètres…).
 */
export function MobileNav() {
  const [menuOpen, setMenuOpen] = useState(false)

  const barLinkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      "relative flex flex-1 flex-col items-center justify-center gap-[3px]",
      "text-[9.5px] font-semibold tracking-[0.02em] uppercase",
      "transition-colors duration-150",
      isActive ? "text-primary" : "text-muted-foreground/60 hover:text-muted-foreground",
    )

  const menuLinkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      "flex items-center gap-3 rounded-[var(--radius-lg)] px-3 py-3 text-sm font-medium transition-colors",
      isActive ? "bg-primary/8 text-primary font-semibold" : "text-foreground hover:bg-secondary",
    )

  return (
    <>
      {menuOpen && (
        <div className="fixed inset-0 z-[55] md:hidden" onClick={() => setMenuOpen(false)}>
          <div className="absolute inset-0 bg-black/30" />
          <div
            role="dialog"
            aria-label="Menu"
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "absolute inset-x-0 bottom-[58px] max-h-[75vh] overflow-y-auto",
              "rounded-t-[var(--radius-xl)] border-t border-border/40 bg-card p-2 shadow-xl",
            )}
          >
            {/* Un clic sur une entrée navigue et referme le menu. */}
            <nav className="flex flex-col" onClick={() => setMenuOpen(false)}>
              {allItems.map((item) => (
                <NavLink key={item.to} to={item.to} className={menuLinkClass}>
                  <item.icon className="h-[18px] w-[18px] shrink-0 text-muted-foreground" />
                  {item.label}
                </NavLink>
              ))}
              <div className="mx-3 my-1 h-px bg-border/40" />
              <NavLink to="/settings" className={menuLinkClass}>
                <Settings className="h-[18px] w-[18px] shrink-0 text-muted-foreground" />
                Paramètres
              </NavLink>
              <a
                href={getEnv("VITE_MEALIE_URL")}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 rounded-[var(--radius-lg)] px-3 py-3 text-sm font-medium text-foreground hover:bg-secondary"
              >
                <ExternalLink className="h-[18px] w-[18px] shrink-0 text-muted-foreground" />
                Mealie
              </a>
            </nav>
          </div>
        </div>
      )}

      <nav
        className={cn(
          "fixed bottom-0 inset-x-0 md:hidden",
          /* Menu ouvert : au-dessus de son fond (et du bouton de l'assistant) pour rester cliquable. */
          menuOpen ? "z-[60]" : "z-50",
          "border-t border-border/40 bg-card/95 backdrop-blur-md",
          "shadow-[0_-1px_8px_oklch(0_0_0/0.06)]",
        )}
      >
        <div className="flex h-[58px] items-stretch">
          {barItems.map((item) => (
            <NavLink key={item.to} to={item.to} className={barLinkClass}>
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-7 rounded-full bg-primary" />
                  )}
                  <item.icon
                    className={cn("h-[19px] w-[19px] transition-transform duration-150", isActive && "scale-110")}
                  />
                  <span>{SHORT_LABELS[item.to] ?? item.label}</span>
                </>
              )}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-label="Menu"
            className={barLinkClass({ isActive: menuOpen })}
          >
            {menuOpen ? <X className="h-[19px] w-[19px]" /> : <Menu className="h-[19px] w-[19px]" />}
            <span>Menu</span>
          </button>
        </div>
      </nav>
    </>
  )
}
