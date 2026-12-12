import { useCallback, useRef, useState } from "react"
import { generateRecipeDetailsUseCase } from "../../infrastructure/container.ts"
import type { RecipeDetailsDraft, RecipeDetailsRequest } from "../../domain/recipe/services/IRecipeDetailsSource.ts"

type Mode = "web" | "ai"

export function useGenerateRecipeDetails() {
  const [drafts, setDrafts] = useState<RecipeDetailsDraft[]>([])
  const [loading, setLoading] = useState<Mode | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Ignore la réponse d'une requête dépassée (autre mode lancé, fenêtre fermée).
  const requestRef = useRef(0)

  const run = useCallback(async (mode: Mode, request: RecipeDetailsRequest) => {
    const id = ++requestRef.current
    setLoading(mode)
    setError(null)
    setDrafts([])
    try {
      const result = mode === "web"
        ? await generateRecipeDetailsUseCase.searchWeb(request.name)
        : [await generateRecipeDetailsUseCase.imagine(request)]
      if (id !== requestRef.current) return
      setDrafts(result)
      if (result.length === 0) setError("Aucune recette trouvée sous ce nom sur internet.")
    } catch (e) {
      if (id !== requestRef.current) return
      setError(e instanceof Error ? e.message : "Génération impossible")
    } finally {
      if (id === requestRef.current) setLoading(null)
    }
  }, [])

  const reset = useCallback(() => {
    requestRef.current += 1
    setDrafts([])
    setLoading(null)
    setError(null)
  }, [])

  return { drafts, loading, error, run, reset }
}
