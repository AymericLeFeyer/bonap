import { describe, expect, it } from "vitest"
import { sortRecipesByCalories } from "./calorie.ts"
import { applyCaloriesAdjustment, readCaloriesAdjustment } from "./calorieAdjustment.ts"
import { nutritionForServings } from "./nutritionDisplay.ts"

const recipe = (name: string, calories?: number) => ({
  name,
  tags: calories === undefined ? [{ slug: "vegetarien" }] : [{ slug: `calorie-${calories}` }],
})

describe("sortRecipesByCalories", () => {
  const recipes = [recipe("Salade", 250), recipe("Sans info"), recipe("Lasagnes", 720), recipe("Soupe", 180)]

  it("de la plus calorique à la moins calorique, sans calories à la fin", () => {
    expect(sortRecipesByCalories(recipes, "desc").map((r) => r.name)).toEqual(["Lasagnes", "Salade", "Soupe", "Sans info"])
  })

  it("ordre croissant, sans calories toujours à la fin", () => {
    expect(sortRecipesByCalories(recipes, "asc").map((r) => r.name)).toEqual(["Soupe", "Salade", "Lasagnes", "Sans info"])
  })
})

describe("ajustement des calories", () => {
  it("applique le pourcentage enregistré aux calories affichées, pas aux macros", () => {
    const adjusted = nutritionForServings({
      nutrition: { calories: "400 kcal", proteinContent: "20 g" },
      extras: { nutritionPerServing: "true", nutritionCaloriesAdjustmentPct: "-25" },
    }, 2)
    expect(adjusted.calories).toBe(600)
    expect(adjusted.proteinContent).toBe(40)
  })

  it("borne et arrondit l'ajustement, ignore une valeur illisible", () => {
    expect(readCaloriesAdjustment({ extras: { nutritionCaloriesAdjustmentPct: "-150" } })).toBe(-90)
    expect(readCaloriesAdjustment({ extras: { nutritionCaloriesAdjustmentPct: "abc" } })).toBe(0)
    expect(applyCaloriesAdjustment(500, 10)).toBeCloseTo(550)
  })
})
