import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("../settings/ServerSettingsService.ts", () => ({ saveSettingToServer: vi.fn() }))

const { ThemeService } = await import("./ThemeService.ts")

describe("ThemeService.getTheme", () => {
  afterEach(() => {
    localStorage.clear()
    delete window.__ENV__
  })

  it("VITE_THEME sert de thème par défaut", () => {
    window.__ENV__ = { VITE_THEME: "dark" } as Window["__ENV__"]
    expect(new ThemeService().getTheme()).toBe("dark")
  })

  it("le choix fait dans les Paramètres l'emporte sur VITE_THEME (issue #213)", () => {
    window.__ENV__ = { VITE_THEME: "dark" } as Window["__ENV__"]
    localStorage.setItem("bonap_theme", "light")
    expect(new ThemeService().getTheme()).toBe("light")
  })

  it("système par défaut", () => {
    expect(new ThemeService().getTheme()).toBe("system")
  })
})
