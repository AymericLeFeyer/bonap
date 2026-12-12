import type { IRecipeRepository } from "../../../domain/recipe/repositories/IRecipeRepository.ts"

/**
 * Import d'une URL par le scraper de Mealie (même option que dans Mealie) :
 * vidéos Instagram / Facebook / TikTok, ou page que Bonap ne sait pas lire.
 * Les vidéos demandent que l'IA soit activée côté Mealie.
 */
export class ImportRecipeWithMealieUseCase {
  private readonly recipeRepository: IRecipeRepository

  constructor(recipeRepository: IRecipeRepository) {
    this.recipeRepository = recipeRepository
  }

  /** @returns le slug de la recette créée */
  async execute(url: string): Promise<string> {
    return this.recipeRepository.importFromUrl(url.trim())
  }
}
