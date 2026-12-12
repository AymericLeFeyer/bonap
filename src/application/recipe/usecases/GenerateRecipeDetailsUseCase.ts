import type {
  IRecipeImaginer,
  IRecipeWebSearch,
  RecipeDetailsDraft,
  RecipeDetailsRequest,
} from "../../../domain/recipe/services/IRecipeDetailsSource.ts"

/**
 * Propose ingrédients et étapes pour une recette qui n'en a pas : recettes du
 * même nom trouvées sur internet, ou recette imaginée par l'IA. Rien n'est
 * enregistré : la proposition remplit le formulaire, validé par l'utilisateur.
 */
export class GenerateRecipeDetailsUseCase {
  private readonly webSearch: IRecipeWebSearch
  private readonly imaginer: IRecipeImaginer

  constructor(webSearch: IRecipeWebSearch, imaginer: IRecipeImaginer) {
    this.webSearch = webSearch
    this.imaginer = imaginer
  }

  async searchWeb(name: string): Promise<RecipeDetailsDraft[]> {
    if (!name.trim()) return []
    return this.webSearch.search(name)
  }

  async imagine(request: RecipeDetailsRequest): Promise<RecipeDetailsDraft> {
    if (!request.name.trim()) throw new Error("La recette n'a pas de nom")
    return this.imaginer.imagine(request)
  }
}
