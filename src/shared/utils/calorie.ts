const PREFIX = "calorie-"

export function buildCalorieTag(calories: number): string {
  return `${PREFIX}${calories}`
}

export function isCalorieTag(tag: { slug: string }): boolean {
  return tag.slug.startsWith(PREFIX)
}

export function getCaloriesFromTags(
  tags?: { slug: string }[],
): number | null {
  if (!tags?.length) return null

  const tag = tags.find(t => t.slug.startsWith(PREFIX))
  if (!tag) return null

  const value = Number(tag.slug.replace(PREFIX, ""))
  return isNaN(value) ? null : value
}
/** Tri « Calories » : fait côté client, la liste Mealie ne renvoie pas la nutrition. */
export const CALORIES_ORDER_BY = "calories"

/**
 * Trie par calories par portion (tag calorie-N). Les recettes sans calories
 * restent à la fin, quel que soit le sens.
 */
export function sortRecipesByCalories<T extends { tags?: { slug: string }[]; name?: string }>(
  recipes: T[],
  direction: "asc" | "desc",
): T[] {
  const sign = direction === "asc" ? 1 : -1
  return recipes
    .map((recipe) => ({ recipe, calories: getCaloriesFromTags(recipe.tags) }))
    .sort((a, b) => {
      if (a.calories === null || b.calories === null) {
        if (a.calories === b.calories) return (a.recipe.name ?? "").localeCompare(b.recipe.name ?? "", "fr")
        return a.calories === null ? 1 : -1
      }
      return (a.calories - b.calories) * sign
        || (a.recipe.name ?? "").localeCompare(b.recipe.name ?? "", "fr")
    })
    .map(({ recipe }) => recipe)
}
