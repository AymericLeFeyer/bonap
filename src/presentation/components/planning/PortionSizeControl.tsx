import type { MealieMealPlan } from "../../../shared/types/mealie.ts"
import { PORTION_SIZES, type PortionSize } from "../../../shared/utils/mealText.ts"
import { PORTION_LABELS, getMealCalories, getMealPortion } from "../../../shared/utils/mealCalories.ts"
import { cn } from "../../../lib/utils.ts"

const SHORT_LABELS: Record<PortionSize, string> = { small: "P", normal: "N", large: "G" }
const HINTS: Record<PortionSize, string> = { small: " (−15 % kcal)", normal: "", large: " (+15 % kcal)" }

interface PortionSizeControlProps {
  meal: MealieMealPlan
  onChange: (meal: MealieMealPlan, portion: PortionSize) => void
  className?: string
}

/** Taille de portion mangée (petite / normale / grande) + kcal par personne qui en découlent. */
export function PortionSizeControl({ meal, onChange, className }: PortionSizeControlProps) {
  const current = getMealPortion(meal)
  const kcal = getMealCalories(meal)
  return (
    <div
      className={cn("flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1", className)}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div role="radiogroup" aria-label="Taille de portion" className="flex shrink-0 items-center rounded-[var(--radius-sm)] border border-border/50 overflow-hidden">
        {PORTION_SIZES.map((size) => (
          <button
            key={size}
            type="button"
            role="radio"
            aria-checked={current === size}
            aria-label={PORTION_LABELS[size]}
            title={`${PORTION_LABELS[size]}${HINTS[size]}`}
            onClick={() => { if (size !== current) onChange(meal, size) }}
            className={cn(
              "px-1.5 py-0.5 text-[10px] font-bold leading-none transition-colors",
              current === size
                ? size === "normal"
                  ? "bg-secondary text-foreground"
                  : "bg-primary text-primary-foreground"
                : "text-muted-foreground/70 hover:bg-secondary hover:text-foreground",
            )}
          >
            {SHORT_LABELS[size]}
          </button>
        ))}
      </div>
      {kcal !== null && (
        <span
          className="text-[10px] font-semibold tabular-nums text-muted-foreground"
          title="Kcal par personne, taille de portion comprise"
        >
          {kcal} kcal
        </span>
      )}
    </div>
  )
}
