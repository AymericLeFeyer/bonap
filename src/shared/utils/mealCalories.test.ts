import { describe, it, expect } from "vitest"
import type { MealieMealPlan, MealieRecipe } from "../types/mealie.ts"
import { getMealCalories, getMealPortion, sumMealCalories } from "./mealCalories.ts"

function meal(text: string | undefined, kcal?: number): Pick<MealieMealPlan, "text" | "recipe"> {
  const recipe = {
    id: "r", slug: "r", name: "R",
    tags: kcal === undefined ? [] : [{ id: "t", name: `calorie-${kcal}`, slug: `calorie-${kcal}` }],
  } as unknown as MealieRecipe
  return { text, recipe }
}

describe("getMealPortion", () => {
  it("vaut normale sans marqueur", () => {
    expect(getMealPortion({ text: "[s:4]note" })).toBe("normal")
    expect(getMealPortion({ text: undefined })).toBe("normal")
  })

  it("lit le marqueur parmi les autres", () => {
    expect(getMealPortion({ text: "[s:4][c:dessert][p:small][b:freezer:2026-11-02]x" })).toBe("small")
  })
})

describe("getMealCalories", () => {
  it("applique −15 % / +15 % selon la portion", () => {
    expect(getMealCalories(meal(undefined, 600))).toBe(600)
    expect(getMealCalories(meal("[p:small]", 600))).toBe(510)
    expect(getMealCalories(meal("[s:2][p:large]", 600))).toBe(690)
  })

  it("compte 1500 kcal forfaitaires au resto / chez des amis, avec la portion", () => {
    const out = (slug: string, text?: string) =>
      ({ text, recipe: { id: slug, slug, name: slug, tags: [] } as unknown as MealieRecipe })
    expect(getMealCalories(out("resto"))).toBe(1500)
    expect(getMealCalories(out("on-est-invites", "[p:large]"))).toBe(1725)
    expect(getMealCalories(out("resto", "[p:small]"))).toBe(1275)
  })

  it("renvoie null sans tag calorie", () => {
    expect(getMealCalories(meal("[p:large]"))).toBeNull()
    expect(getMealCalories({ text: "", recipe: undefined })).toBeNull()
  })
})

describe("sumMealCalories", () => {
  it("additionne les kcal connues et compte les manquantes", () => {
    expect(sumMealCalories([meal("[p:small]", 600), meal(undefined, 300), meal("x")]))
      .toEqual({ total: 810, missing: 1 })
  })
})
