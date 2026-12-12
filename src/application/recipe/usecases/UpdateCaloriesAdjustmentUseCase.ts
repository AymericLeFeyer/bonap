import type { IRecipeRepository } from "../../../domain/recipe/repositories/IRecipeRepository.ts"
import type { MealieRecipe } from "../../../shared/types/mealie.ts"

/** Corrige les calories d'une recette d'un pourcentage (0 = retour au calcul). */
export class UpdateCaloriesAdjustmentUseCase {
  private recipeRepository: IRecipeRepository

  constructor(recipeRepository: IRecipeRepository) {
    this.recipeRepository = recipeRepository
  }

  async execute(slug: string, pct: number): Promise<MealieRecipe> {
    return this.recipeRepository.updateCaloriesAdjustment(slug, pct)
  }
}
