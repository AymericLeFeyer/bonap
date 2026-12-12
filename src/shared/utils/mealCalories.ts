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

/**
 * Repas pris à l'extérieur (recettes Mealie « Resto » et « On est invités ») :
 * pas d'ingrédients donc pas de calories calculées ; on compte une valeur
 * forfaitaire, en général on y mange beaucoup.
 */
export const EATING_OUT_SLUGS: readonly string[] = ["resto", "on-est-invites"]
export const EATING_OUT_KCAL = 1500

function baseCalories(recipe: MealieMealPlan["recipe"]): number | null {
  const fromTags = getCaloriesFromTags(recipe?.tags)
  if (fromTags !== null) return fromTags
  return recipe?.slug && EATING_OUT_SLUGS.includes(recipe.slug) ? EATING_OUT_KCAL : null
}

export function getMealPortion(meal: Pick<MealieMealPlan, "text">): PortionSize {
  return decodeMealText(meal.text).portion ?? "normal"
}

/**
 * Kcal réellement mangées par personne pour ce repas : tag `calorie-N` de la
 * recette (déjà par portion et ajusté), ou forfait des repas à l'extérieur,
 * × facteur de taille de portion. null si la recette n'a pas de calories.
 */
export function getMealCalories(meal: Pick<MealieMealPlan, "text" | "recipe">): number | null {
  const base = baseCalories(meal.recipe)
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
