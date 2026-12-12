import { useCallback, useState } from "react"
import { updateCaloriesAdjustmentUseCase } from "../../infrastructure/container.ts"
import type { MealieRecipe } from "../../shared/types/mealie.ts"

export function useCaloriesAdjustment() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const saveAdjustment = useCallback(async (slug: string, pct: number): Promise<MealieRecipe | null> => {
    setSaving(true)
    setError(null)
    try {
      return await updateCaloriesAdjustmentUseCase.execute(slug, pct)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement de l'ajustement impossible")
      return null
    } finally {
      setSaving(false)
    }
  }, [])

  return { saveAdjustment, saving, error }
}
