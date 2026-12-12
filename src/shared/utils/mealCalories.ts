import type { MealieMealPlan } from "../types/mealie.ts"
import { getCaloriesFromTags } from "./calorie.ts"
import { decodeMealText, type PortionSize } from "./mealText.ts"

/** Petite portion = −15 % de kcal, grande = +15 %. */
export const PORTION_FACTORS: Record<PortionSize, number> = {
  small: 0.85,
  normal: 1,
  large: 1.15,
}

export const PORTION_LABELS: Record<PortionSize, string> = {
  small: "Petite portion",
  normal: "Portion normale",
  large: "Grande portion",
}

export function getMealPortion(meal: Pick<MealieMealPlan, "text">): PortionSize {
  return decodeMealText(meal.text).portion ?? "normal"
}

/**
 * Kcal réellement mangées par personne pour ce repas : tag `calorie-N` de la
 * recette (déjà par portion et ajusté) × facteur de taille de portion.
 * null si la recette n'a pas de calories.
 */
export function getMealCalories(meal: Pick<MealieMealPlan, "text" | "recipe">): number | null {
  const base = getCaloriesFromTags(meal.recipe?.tags)
  if (base === null) return null
  return Math.round(base * PORTION_FACTORS[getMealPortion(meal)])
}

/** Total kcal par personne d'un ensemble de repas ; `missing` = repas sans calories connues. */
export function sumMealCalories(meals: Pick<MealieMealPlan, "text" | "recipe">[]): { total: number; missing: number } {
  let total = 0
  let missing = 0
  for (const meal of meals) {
    const kcal = getMealCalories(meal)
    if (kcal === null) missing++
    else total += kcal
  }
  return { total, missing }
}
