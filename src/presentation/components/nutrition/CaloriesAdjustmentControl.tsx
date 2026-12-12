import { useState } from "react"
import { Loader2, Minus, Plus } from "lucide-react"
import type { MealieRecipe } from "../../../shared/types/mealie.ts"
import {
  CALORIES_ADJUSTMENT_RANGE,
  clampCaloriesAdjustment,
  readCaloriesAdjustment,
} from "../../../shared/utils/calorieAdjustment.ts"
import { NUTRITION_EXTRAS } from "../../../shared/utils/nutritionCoverage.ts"
import { nutritionForServings } from "../../../shared/utils/nutritionDisplay.ts"
import { useCaloriesAdjustment } from "../../hooks/useCaloriesAdjustment.ts"
import { Button } from "../ui/button.tsx"

const STEP = 5

/**
 * Corrige les calories calculées d'un pourcentage (portion plus copieuse,
 * cuisson plus grasse…). L'ajustement est conservé lors des recalculs CIQUAL.
 * À monter avec `key={slug:ajustement}` pour repartir de la valeur enregistrée.
 */
export function CaloriesAdjustmentControl({
  recipe,
  onSaved,
}: {
  recipe: MealieRecipe
  onSaved: (recipe: MealieRecipe) => void
}) {
  const saved = readCaloriesAdjustment(recipe)
  const [draft, setDraft] = useState(saved)
  const { saveAdjustment, saving, error } = useCaloriesAdjustment()

  const withoutAdjustment = { ...recipe, extras: { ...recipe.extras, [NUTRITION_EXTRAS.caloriesAdjustmentPct]: "0" } }
  const computed = nutritionForServings(withoutAdjustment, 1).calories
  if (computed === undefined) return null
  const preview = Math.round(computed * (1 + draft / 100))
  const dirty = draft !== saved

  const change = (value: number) => setDraft(clampCaloriesAdjustment(value))
  const save = async (value: number) => {
    const updated = await saveAdjustment(recipe.slug, value)
    if (updated) onSaved(updated)
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">Ajuster les calories</span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7"
            onClick={() => change(draft - STEP)}
            disabled={saving || draft <= CALORIES_ADJUSTMENT_RANGE.min}
            aria-label="Diminuer de 5 %"
          >
            <Minus className="h-3 w-3" />
          </Button>
          <label className="flex h-7 items-center rounded-[var(--radius-md)] border border-border bg-background px-2">
            <input
              type="number"
              inputMode="numeric"
              value={draft}
              min={CALORIES_ADJUSTMENT_RANGE.min}
              max={CALORIES_ADJUSTMENT_RANGE.max}
              step={STEP}
              onChange={(e) => change(Number(e.target.value))}
              disabled={saving}
              className="w-10 bg-transparent text-right tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              aria-label="Ajustement des calories en pourcentage"
            />
            <span className="ml-0.5 text-muted-foreground">%</span>
          </label>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7"
            onClick={() => change(draft + STEP)}
            disabled={saving || draft >= CALORIES_ADJUSTMENT_RANGE.max}
            aria-label="Augmenter de 5 %"
          >
            <Plus className="h-3 w-3" />
          </Button>
        </div>
        <span className="tabular-nums text-muted-foreground">
          {Math.round(computed)} → <span className="font-medium text-foreground">{preview} kcal</span> / portion
        </span>
        {dirty && (
          <Button type="button" size="sm" className="h-7" onClick={() => void save(draft)} disabled={saving}>
            {saving && <Loader2 className="h-3 w-3 animate-spin" />}
            Enregistrer
          </Button>
        )}
        {!dirty && saved !== 0 && (
          <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => void save(0)} disabled={saving}>
            Réinitialiser
          </Button>
        )}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
