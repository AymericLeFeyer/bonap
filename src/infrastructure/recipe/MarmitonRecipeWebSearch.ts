import type { IRecipeWebSearch, RecipeDetailsDraft } from "../../domain/recipe/services/IRecipeDetailsSource.ts"
import { getIngressBasename } from "../../shared/utils/env.ts"
import { parseIngredientRegex } from "../../shared/utils/ingredientParser.ts"
import { parseLooseMinutes } from "./recipeDetailsPrompts.ts"

interface MarmitonResult {
  name: string
  marmitonUrl: string
  ingredients: string[]
  steps: string[]
  prepTime?: string
  cookTime?: string
  recipeYield?: string
}

const MAX_RESULTS = 5

export function toWebDraft(result: MarmitonResult): RecipeDetailsDraft {
  const servings = Number.parseInt(String(result.recipeYield ?? "").match(/\d+/)?.[0] ?? "", 10)
  return {
    origin: "web",
    title: result.name,
    url: result.marmitonUrl,
    ingredients: result.ingredients.map(parseIngredientRegex).filter((ingredient) => ingredient.food),
    instructions: result.steps.map((step) => step.trim()).filter(Boolean),
    servings: Number.isFinite(servings) && servings > 0 ? servings : undefined,
    prepMinutes: parseLooseMinutes(result.prepTime),
    cookMinutes: parseLooseMinutes(result.cookTime),
  }
}

/** Recherche par le BFF (proxy Marmiton, déjà utilisé par la page Explorer). */
export class MarmitonRecipeWebSearch implements IRecipeWebSearch {
  async search(name: string): Promise<RecipeDetailsDraft[]> {
    const params = new URLSearchParams({ q: name.trim(), limit: String(MAX_RESULTS) })
    let res: Response
    try {
      res = await fetch(`${getIngressBasename()}/api/bonap/marmiton/search?${params.toString()}`)
    } catch {
      throw new Error("Recherche internet indisponible : le serveur Bonap ne répond pas")
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null) as { error?: string } | null
      throw new Error(body?.error?.trim() || `Recherche internet impossible (${res.status})`)
    }
    const data = await res.json() as { results?: MarmitonResult[] }
    return (data.results ?? [])
      .map(toWebDraft)
      .filter((draft) => draft.ingredients.length > 0 || draft.instructions.length > 0)
  }
}
