import type { MealieRecipe } from "../types/mealie.ts"
import { NUTRITION_EXTRAS } from "./nutritionCoverage.ts"

/** Bornes de l'ajustement manuel des calories, en %. */
export const CALORIES_ADJUSTMENT_RANGE = { min: -90, max: 200 } as const

export function clampCaloriesAdjustment(pct: number): number {
  if (!Number.isFinite(pct)) return 0
  const rounded = Math.round(pct)
  return Math.min(CALORIES_ADJUSTMENT_RANGE.max, Math.max(CALORIES_ADJUSTMENT_RANGE.min, rounded))
}

/** Ajustement enregistré sur la recette (0 si absent ou illisible). */
export function readCaloriesAdjustment(recipe: Pick<MealieRecipe, "extras">): number {
  const raw = recipe.extras?.[NUTRITION_EXTRAS.caloriesAdjustmentPct]
  if (raw === undefined || raw === "") return 0
  return clampCaloriesAdjustment(Number.parseFloat(raw))
}

/** Calories après ajustement (`pct` = 0 → inchangées). */
export function applyCaloriesAdjustment(calories: number, pct: number): number {
  return calories * (1 + clampCaloriesAdjustment(pct) / 100)
}
