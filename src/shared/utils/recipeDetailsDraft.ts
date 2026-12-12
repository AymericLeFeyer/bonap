import type { RecipeFormData, RecipeFormIngredient } from "../types/mealie.ts"
import type { RecipeDetailsDraft } from "../../domain/recipe/services/IRecipeDetailsSource.ts"

const EMPTY_INGREDIENT: RecipeFormIngredient = { quantity: "1", unit: "", food: "", note: "" }

export function hasFormIngredients(form: Pick<RecipeFormData, "recipeIngredient">): boolean {
  return form.recipeIngredient.some((ingredient) => ingredient.food.trim() || ingredient.note.trim())
}

export function hasFormInstructions(form: Pick<RecipeFormData, "recipeInstructions">): boolean {
  return form.recipeInstructions.some((step) => step.text.trim())
}

/** Une recette « sans détails » : pas d'ingrédient ou pas d'étape. */
export function lacksRecipeDetails(form: Pick<RecipeFormData, "recipeIngredient" | "recipeInstructions">): boolean {
  return !hasFormIngredients(form) || !hasFormInstructions(form)
}

/**
 * Champs du formulaire à remplir avec une proposition : seulement ce qui est
 * vide (ingrédients, étapes, temps, portions), jamais ce que l'utilisateur a saisi.
 */
export function draftToFormPatch(form: RecipeFormData, draft: RecipeDetailsDraft): Partial<RecipeFormData> {
  const patch: Partial<RecipeFormData> = {}
  if (!hasFormIngredients(form) && draft.ingredients.length > 0) {
    patch.recipeIngredient = [...draft.ingredients, { ...EMPTY_INGREDIENT }]
  }
  if (!hasFormInstructions(form) && draft.instructions.length > 0) {
    patch.recipeInstructions = draft.instructions.map((text) => ({ text }))
  }
  if (!form.prepTime.trim() && draft.prepMinutes) patch.prepTime = String(draft.prepMinutes)
  if (!form.performTime.trim() && draft.cookMinutes) patch.performTime = String(draft.cookMinutes)
  if (!form.recipeYield?.trim() && draft.servings) patch.recipeYield = String(draft.servings)
  return patch
}
