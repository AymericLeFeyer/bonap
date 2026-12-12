import { Outlet } from "react-router-dom"
import { MobileNav } from "./MobileNav.tsx"
import { Sidebar } from "./Sidebar.tsx"
import { AssistantDrawer } from "./AssistantDrawer.tsx"
import { useSidebar } from "../hooks/useSidebar.ts"
import { cn } from "../../lib/utils.ts"

export function Layout() {
  const { collapsed, toggleCollapsed } = useSidebar()

  return (
    <div className="min-h-screen bg-background">
      {/* ── Sidebar desktop (hidden on mobile) ── */}
      <div className="hidden md:block">
        <Sidebar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
      </div>

      {/* ── Contenu principal ── */}
      <main
        className={cn(
          "transition-[margin-left] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]",
          /* Desktop : marge gauche selon état sidebar */
          "md:ml-[240px]",
          collapsed && "md:ml-[60px]",
          /* Mobile : plein écran */
          "ml-0",
          /* Padding contenu */
          "px-4 py-5 md:px-7 md:py-7",
          /* Extra espace bas pour nav mobile */
          "pb-24 md:pb-7",
        )}
      >
        <Outlet />
      </main>

      {/* ── Navigation basse mobile + menu burger ── */}
      <MobileNav />

      <AssistantDrawer />
    </div>
  )
}
