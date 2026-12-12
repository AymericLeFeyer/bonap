import type { RecipeFormIngredient } from "../../../shared/types/mealie.ts"

/** Ingrédients et étapes proposés pour compléter une recette, avant validation. */
export interface RecipeDetailsDraft {
  origin: "web" | "ai"
  title: string
  /** Page source (recherche internet). */
  url?: string
  ingredients: RecipeFormIngredient[]
  instructions: string[]
  servings?: number
  prepMinutes?: number
  cookMinutes?: number
}

export interface RecipeDetailsRequest {
  name: string
  description?: string
  servings?: number
}

/** Recettes du même nom trouvées sur internet. */
export interface IRecipeWebSearch {
  search(name: string): Promise<RecipeDetailsDraft[]>
}

/** Recette imaginée par l'IA à partir du nom (et de la description). */
export interface IRecipeImaginer {
  imagine(request: RecipeDetailsRequest): Promise<RecipeDetailsDraft>
}
