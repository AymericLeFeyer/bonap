/**
 * Import d'une recette depuis une page web (issue #207).
 *
 * Le BFF renvoie `partial` quand la page déclare une recette en JSON-LD mais
 * sans ses étapes : nom, ingrédients et image y sont fiables, il ne manque que
 * la préparation. L'IA (ou Mealie) fournit le reste, `partial` prime sur les
 * champs qu'il renseigne.
 */

export interface ImportedRecipeFields {
  name: string
  ingredients: string[]
  steps: string[]
  tags: string[]
  imageUrl: string
  prepTime: string
  cookTime: string
  totalTime: string
  recipeYield?: string
}

const MIN_INGREDIENTS = 2

function filledList(value: string[] | undefined): string[] {
  return (value ?? []).filter((v) => typeof v === "string" && v.trim() !== "")
}

// Une quantité chiffrée (« 125 g », « 1 ½ ») : sans elle, une liste ne donne
// que des noms d'aliments (le JSON-LD de papillesetpupilles.fr).
const QUANTITY_RE = /[0-9½¼¾⅓⅔]/

/**
 * Faut-il garder les ingrédients de la page plutôt que ceux trouvés ailleurs ?
 * Oui s'ils sont assez nombreux, sauf si ce ne sont que des noms alors que
 * l'autre liste donne les quantités. Même règle que le BFF (`bff-recipe-import.cjs`).
 */
export function preferPartialIngredients(partialList: string[], foundList: string[]): boolean {
  if (partialList.length === 0) return false
  if (foundList.length < MIN_INGREDIENTS) return true
  if (partialList.length < MIN_INGREDIENTS) return false
  return partialList.some((i) => QUANTITY_RE.test(i)) || !foundList.some((i) => QUANTITY_RE.test(i))
}

/** Vrai si la recette a un nom, au moins deux ingrédients et au moins une étape. */
export function isCompleteImportedRecipe(recipe: Partial<ImportedRecipeFields> | null | undefined): boolean {
  if (!recipe?.name?.trim()) return false
  return filledList(recipe.ingredients).length >= MIN_INGREDIENTS && filledList(recipe.steps).length > 0
}

/** Complète `found` avec les champs renseignés de `partial`. */
export function mergeImportedRecipe<T extends ImportedRecipeFields>(
  partial: Partial<ImportedRecipeFields> | null | undefined,
  found: T,
): T {
  if (!partial) return found
  const merged: T = { ...found }
  if (partial.name?.trim()) merged.name = partial.name
  const partialIngredients = filledList(partial.ingredients)
  if (preferPartialIngredients(partialIngredients, filledList(merged.ingredients))) {
    merged.ingredients = partialIngredients
  }
  if (filledList(partial.steps).length > 0) merged.steps = filledList(partial.steps)
  if (filledList(partial.tags).length > 0) merged.tags = filledList(partial.tags)
  for (const key of ["imageUrl", "prepTime", "cookTime", "totalTime", "recipeYield"] as const) {
    const value = partial[key]
    if (typeof value === "string" && value.trim()) merged[key] = value
  }
  return merged
}
