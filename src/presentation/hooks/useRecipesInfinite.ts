import { useCallback, useEffect, useRef, useState } from "react"
import type { MealieRecipe, RecipeFilters } from "../../shared/types/mealie.ts"
import { getRecipesUseCase } from "../../infrastructure/container.ts"
import { CALORIES_ORDER_BY, sortRecipesByCalories } from "../../shared/utils/calorie.ts"

const PER_PAGE = 50
// Tri côté client : toutes les recettes sont chargées d'un coup, par pages.
const CLIENT_SORT_PER_PAGE = 100
const CLIENT_SORT_MAX_PAGES = 50

/** Toutes les recettes correspondant aux filtres, triées par calories. */
async function loadAllSortedByCalories(filters: RecipeFilters): Promise<MealieRecipe[]> {
  const apiFilters: RecipeFilters = { ...filters, orderBy: "name", orderDirection: "asc" }
  const all: MealieRecipe[] = []
  for (let page = 1; page <= CLIENT_SORT_MAX_PAGES; page++) {
    const data = await getRecipesUseCase.execute(page, CLIENT_SORT_PER_PAGE, apiFilters)
    all.push(...data.items)
    if (page >= data.totalPages) break
  }
  return sortRecipesByCalories(all, filters.orderDirection === "asc" ? "asc" : "desc")
}

export function useRecipesInfinite(filters: RecipeFilters = {}) {
  const [recipes, setRecipes] = useState<MealieRecipe[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(true)
  const pageRef = useRef(1)
  const loadingRef = useRef(false)

  // Stable serialization of filters to detect changes
  const filtersKey = JSON.stringify({
    search: filters.search ?? "",
    categories: [...(filters.categories ?? [])].sort(),
    tags: [...(filters.tags ?? [])].sort(),
    tools: [...(filters.tools ?? [])].sort(),
    orderBy: filters.orderBy ?? null,
    orderDirection: filters.orderDirection ?? null,
  })

  const reset = useCallback(() => {
    setRecipes([])
    setError(null)
    setHasMore(true)
    pageRef.current = 1
  }, [])

  const loadMore = useCallback(
    async (currentFilters: RecipeFilters) => {
      if (loadingRef.current) return
      loadingRef.current = true
      setLoading(true)
      try {
        if (currentFilters.orderBy === CALORIES_ORDER_BY) {
          setRecipes(await loadAllSortedByCalories(currentFilters))
          setHasMore(false)
          return
        }
        const data = await getRecipesUseCase.execute(
          pageRef.current,
          PER_PAGE,
          currentFilters,
        )
        setRecipes((prev) => [...prev, ...data.items])
        setHasMore(pageRef.current < data.totalPages)
        pageRef.current += 1
      } catch (err) {
        setError(err instanceof Error ? err.message : "Une erreur est survenue")
        setHasMore(false)
      } finally {
        setLoading(false)
        loadingRef.current = false
      }
    },
    [],
  )

  // Filters ref to access current filters in loadMore (avoids stale closure)
  const filtersRef = useRef<RecipeFilters>(filters)
  filtersRef.current = filters

  // Reset and reload when filters change
  useEffect(() => {
    reset()
  }, [filtersKey, reset])

  // Load first page after reset
  useEffect(() => {
    if (recipes.length === 0 && hasMore && !loadingRef.current) {
      void loadMore(filtersRef.current)
    }
  }, [recipes.length, hasMore, loadMore])

  const stableLoadMore = useCallback(() => {
    if (!loadingRef.current) {
      void loadMore(filtersRef.current)
    }
  }, [loadMore])

  return { recipes, loading, error, hasMore, loadMore: stableLoadMore }
}
