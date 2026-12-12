import { useState, useRef, useEffect, useCallback } from "react"
import { createPortal } from "react-dom"
import {
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ListChecks,
  Loader2, AlertCircle, Eye, Trash2, ShoppingCart, CheckCircle2,
  MessageSquarePlus, MessageSquare, Sparkles, Monitor, Pencil, Check,
} from "lucide-react"
import { Button } from "../components/ui/button.tsx"
import { useNavigate } from "react-router-dom"
import { usePlanning } from "../hooks/usePlanning.ts"
import { useAddRecipesToCart } from "../hooks/useAddRecipesToCart.ts"
import { usePlanningPreferences } from "../hooks/usePlanningPreferences.ts"
import { useFamilySize } from "../hooks/useFamilySize.ts"
import { useFeatureFlags } from "../hooks/useFeatureFlags.ts"
import { RecipePickerDialog } from "../components/RecipePickerDialog.tsx"
import { RecipeDetailModal } from "../components/RecipeDetailModal.tsx"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../components/ui/dialog.tsx"
import { MobileMealSection } from "../components/planning/MobileMealSection.tsx"
import { MealCell } from "../components/planning/MealCell.tsx"
import { GuestsInput } from "../components/planning/GuestsInput.tsx"
import { tastingWarning } from "../../shared/utils/guests.ts"
import { useGuestHistory } from "../hooks/useGuestHistory.ts"
import { previousTastingsFor } from "../../domain/planning/services/GuestHistoryService.ts"
import { decodeMealText, type PortionSize } from "../../shared/utils/mealText.ts"
import { sumMealCalories } from "../../shared/utils/mealCalories.ts"
import { isMobileViewport } from "../../shared/utils/viewport.ts"
import {
  getMealServings, getMealVisibleNote, getInitialServingsForNewMeal,
  formatDayDate, formatDateRange, addDays, fetchAllRecipeDetails,
  getMealCourse, buildMealText, sortMealsByCourse,
} from "../components/planning/planningUtils.ts"
import type { Course, MealieMealPlan, MealieRecipe } from "../../shared/types/mealie.ts"
import { formatDate } from "../../shared/utils/date.ts"
import { cn } from "../../lib/utils.ts"
import { recipeImageUrl } from "../../shared/utils/image.ts"
import { generateBalancedMealPlan } from "../../shared/utils/balancedMealPlanner.ts"
import { getRecipeServings } from "../../shared/utils/servings.ts"
import { encodeMealText } from "../../shared/utils/mealText.ts"
import { returnToStock, takeFromStock, type BatchStockEntry } from "../../shared/utils/batch.ts"
import { updateBatchUseCase } from "../../infrastructure/container.ts"

const DAY_LABELS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"]

const MEAL_TYPES = [
  {
    key: "breakfast",
    label: "Petit-déjeuner",
    color: "bg-[oklch(0.97_0.014_105)] dark:bg-[oklch(0.19_0.014_100)]",
    borderColor: "border-[oklch(0.88_0.028_105)] dark:border-[oklch(0.28_0.018_100)]",
  },
  {
    key: "lunch",
    label: "Déjeuner",
    color: "bg-[oklch(0.97_0.016_78)] dark:bg-[oklch(0.19_0.016_65)]",
    borderColor: "border-[oklch(0.88_0.030_78)] dark:border-[oklch(0.28_0.020_65)]",
  },
  {
    key: "dinner",
    label: "Dîner",
    color: "bg-[oklch(0.96_0.020_55)] dark:bg-[oklch(0.18_0.018_50)]",
    borderColor: "border-[oklch(0.87_0.030_52)] dark:border-[oklch(0.26_0.018_50)]",
  },
] as const


// ─── PlanningPage ─────────────────────────────────────────────────────────────

const DRAG_THRESHOLD = 8

export function PlanningPage() {
  const navigate = useNavigate()
  const {
    mealPlans, loading, error, centerDate, nbDays, setNbDays,
    goToPrevDay, goToNextDay, goToPrevPeriod, goToNextPeriod, goToToday, goToTodayMobile,
    addMeal, deleteMeal, updateMealNote,
  } = usePlanning()
  const { familySize } = useFamilySize()
  const { history: guestHistory, reload: reloadGuestHistory } = useGuestHistory()
  const { flags } = useFeatureFlags()
  const {
    addRecipes: addRecipesToCart,
    loading: addingToCart,
    error: cartError,
    success: cartSuccess,
  } = useAddRecipesToCart()

  const { showBreakfast } = usePlanningPreferences()
  const mealTypes = MEAL_TYPES.filter((t) => t.key !== "breakfast" || showBreakfast)

  const [pickerOpen, setPickerOpen] = useState(false)
  const [pendingSlot, setPendingSlot] = useState<{ date: string; entryType: string; course: Course } | null>(null)
  const [previewRecipe, setPreviewRecipe] = useState<{ slug: string; targetServings?: number } | null>(null)
  const [mobileMenuMeal, setMobileMenuMeal] = useState<{ meal: MealieMealPlan; y: number } | null>(null)
  const [noteDialog, setNoteDialog] = useState<{ meal: MealieMealPlan; value: string; guests: string[] } | null>(null)
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedMealIds, setSelectedMealIds] = useState<Set<number>>(new Set())
  const [autoPlanning, setAutoPlanning] = useState(false)
  const [autoPlanError, setAutoPlanError] = useState<string | null>(null)
  const [autoPlanInfo, setAutoPlanInfo] = useState<string | null>(null)
  /** Vue mobile : lecture seule par défaut, le bouton « Modifier » réactive ajout, suppression et drag & drop. */
  const [mobileEdit, setMobileEdit] = useState(false)
  const mobileMenuMealRef = useRef<((data: { meal: MealieMealPlan; y: number } | null) => void) | null>(null)

  // ── Mobile touch drag state ──
  const touchDragRef = useRef<{
    meal: MealieMealPlan
    startX: number
    startY: number
    active: boolean
    longPressReady: boolean
  } | null>(null)
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [ghostState, setGhostState] = useState<{ meal: MealieMealPlan; x: number; y: number } | null>(null)
  const [mobileDragOver, setMobileDragOver] = useState<{ date: string; type: string } | null>(null)

  useEffect(() => { mobileMenuMealRef.current = setMobileMenuMeal }, [])
  useEffect(() => {
    if (cartSuccess && selectionMode) {
      setSelectionMode(false)
      setSelectedMealIds(new Set())
    }
  }, [cartSuccess, selectionMode])

  const handlePreviewOpenChange = (open: boolean) => {
    if (!open) setPreviewRecipe(null)
  }

  const days = Array.from({ length: nbDays }, (_, i) => addDays(centerDate, i - 1))
  const mobileDays = Array.from({ length: nbDays }, (_, i) => addDays(centerDate, i))
  const handleAddToCart = async () => {
    let filtered: typeof mealPlans
    if (selectionMode && selectedMealIds.size > 0) {
      filtered = mealPlans.filter((m) => selectedMealIds.has(m.id) && m.recipe?.slug && m.recipe?.name)
    } else {
      const visibleDateStrs = new Set(days.map((d) => formatDate(d)))
      filtered = mealPlans.filter((m) => visibleDateStrs.has(m.date) && m.recipe?.slug && m.recipe?.name)
    }
    const meals = filtered.map((m) => {
      const selected = getMealServings(m)
      const base = getRecipeServings(m.recipe)
      const servingsRatio = selected && base && base > 0 ? selected / base : 1
      return { slug: m.recipe!.slug, recipeName: m.recipe!.name, servingsRatio, date: m.date }
    })
    await addRecipesToCart(meals)
  }

  const toggleMealSelection = (id: number) => {
    setSelectedMealIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const getMeals = (date: Date, type: string): MealieMealPlan[] => {
    const key = formatDate(date)
    return sortMealsByCourse(mealPlans.filter((m) => m.date === key && m.entryType === type))
  }

  /** Kcal par personne de la journée (créneaux affichés), taille de portion comprise. */
  const getDayCalories = (date: Date) =>
    sumMealCalories(mealTypes.flatMap(({ key }) => getMeals(date, key)))

  const renderDayCalories = (date: Date, className?: string) => {
    if (!flags.nutrition) return null
    const { total, missing } = getDayCalories(date)
    if (total <= 0) return null
    return (
      <span
        className={cn("text-[11px] font-semibold tabular-nums opacity-80", className)}
        title={missing > 0
          ? `Kcal par personne — ${missing} repas sans calories non compté${missing > 1 ? "s" : ""}`
          : "Kcal par personne sur la journée"}
      >
        {total} kcal{missing > 0 ? "+" : ""}
      </span>
    )
  }

  const hasMainCourse = (date: Date, type: string): boolean =>
    getMeals(date, type).some((m) => getMealCourse(m) === "plat")

  const getLastMeals = (date: Date, type: string, count: number): MealieMealPlan[] => {
    const result: MealieMealPlan[] = []
    const seenKeys = new Set<string>()
    let currentDate = date
    let currentType = type
    for (let i = 0; i < count * 8 && result.length < count; i++) {
      if (currentType === "lunch") {
        currentDate = addDays(currentDate, -1)
        currentType = "dinner"
      } else {
        currentType = "lunch"
      }
      const key = formatDate(currentDate)
      const slots = mealPlans.filter((m) => m.date === key && m.entryType === currentType && getMealCourse(m) === "plat")
      for (const meal of slots) {
        const uniqueKey = meal.recipe?.id ?? meal.title ?? ""
        if (uniqueKey && !seenKeys.has(uniqueKey)) {
          seenKeys.add(uniqueKey)
          result.push(meal)
          if (result.length >= count) break
        }
      }
    }
    return result
  }

  const handleAddMeal = (date: string, entryType: string, course: Course) => {
    setPendingSlot({ date, entryType, course })
    setPickerOpen(true)
  }

  const handleAutoPlan = async () => {
    setAutoPlanning(true)
    setAutoPlanError(null)
    setAutoPlanInfo(null)

    try {
      const emptySlots = days.flatMap((date) => {
        const dateStr = formatDate(date)
        return MEAL_TYPES
          .filter(({ key }) => key !== "breakfast" && !hasMainCourse(date, key))
          .map(({ key }) => ({ date: dateStr, entryType: key as "lunch" | "dinner" }))
      })

      if (emptySlots.length === 0) {
        setAutoPlanInfo("Tous les créneaux de la période affichée ont déjà un plat.")
        return
      }

      const recipes = await fetchAllRecipeDetails()
      const plannedMeals = generateBalancedMealPlan(recipes, mealPlans, emptySlots)

      if (plannedMeals.length === 0) {
        setAutoPlanError("Aucune recette avec données nutritionnelles suffisantes n'a été trouvée pour générer un planning équilibré.")
        return
      }

      for (const plannedMeal of plannedMeals) {
        const servings = getInitialServingsForNewMeal(plannedMeal.recipe, familySize)
        const text = encodeMealText({ servings, course: "plat", note: "" })
        await addMeal(plannedMeal.slot.date, plannedMeal.slot.entryType, plannedMeal.recipe.id, undefined, text || undefined)
      }

      setAutoPlanInfo(`${plannedMeals.length} repas équilibrés ont été ajoutés automatiquement sur la période affichée.`)
    } catch (e) {
      setAutoPlanError(e instanceof Error ? e.message : "Erreur lors de la planification automatique")
    } finally {
      setAutoPlanning(false)
    }
  }

  const handleRecipeSelect = async (recipe: MealieRecipe) => {
    if (!pendingSlot) return
    const servings = getInitialServingsForNewMeal(recipe, familySize)
    const text = encodeMealText({ servings, course: pendingSlot.course, note: "" })
    await addMeal(pendingSlot.date, pendingSlot.entryType, recipe.id, undefined, text || undefined)
    setPendingSlot(null)
  }

  /** Plat pris dans le stock batch : planifié avec sa provenance, puis retiré du stock. */
  const handleBatchSelect = async (recipe: MealieRecipe, entry: BatchStockEntry) => {
    if (!pendingSlot) return
    const slot = pendingSlot
    setPendingSlot(null)
    const servings = getInitialServingsForNewMeal(recipe, familySize)
    const text = encodeMealText({
      servings,
      course: slot.course,
      batch: { location: entry.location, preparedAt: entry.preparedAt },
      note: "",
    })
    await addMeal(slot.date, slot.entryType, recipe.id, undefined, text)
    try {
      await updateBatchUseCase.execute(recipe.slug, (current) => ({
        ...current,
        stock: takeFromStock(current.stock, entry.location, entry.preparedAt).stock,
      }))
    } catch {
      setAutoPlanError(`Le repas est planifié, mais le stock de « ${recipe.name} » n'a pas pu être mis à jour.`)
    }
  }

  /**
   * Supprime un repas. Un plat batch déprogrammé (aujourd'hui ou plus tard)
   * retourne dans le stock ; un repas passé est considéré comme mangé.
   */
  const handleDeleteMeal = useCallback(async (id: number) => {
    const meal = mealPlans.find((m) => m.id === id)
    await deleteMeal(id)
    const batch = meal ? decodeMealText(meal.text).batch : undefined
    const slug = meal?.recipe?.slug
    if (!meal || !batch || !slug || meal.date < formatDate(new Date())) return
    try {
      await updateBatchUseCase.execute(slug, (current) => ({
        ...current,
        stock: returnToStock(current.stock, batch.location, batch.preparedAt),
      }))
    } catch {
      setAutoPlanError("Le repas est supprimé, mais le plat n'a pas pu être remis dans le stock batch.")
    }
  }, [mealPlans, deleteMeal])

  const handleOpenNote = (meal: MealieMealPlan) => {
    setNoteDialog({ meal, value: getMealVisibleNote(meal), guests: decodeMealText(meal.text).guests ?? [] })
  }

  const handleSaveNote = async () => {
    if (!noteDialog) return
    await updateMealNote(
      noteDialog.meal,
      buildMealText(noteDialog.meal, { note: noteDialog.value, guests: noteDialog.guests }),
    )
    setNoteDialog(null)
    void reloadGuestHistory()
  }

  const handleLeftoverSelect = async (date: Date, entryType: string, meal: MealieMealPlan) => {
    const text = encodeMealText({ servings: getMealServings(meal), course: getMealCourse(meal), note: "" }) || undefined
    if (meal.recipe) await addMeal(formatDate(date), entryType, meal.recipe.id, undefined, text)
    else await addMeal(formatDate(date), entryType, undefined, meal.title, text)
  }

  const handleServingsChange = useCallback(async (meal: MealieMealPlan, servings: number) => {
    await updateMealNote(meal, buildMealText(meal, { servings }))
  }, [updateMealNote])

  const handlePortionChange = useCallback(async (meal: MealieMealPlan, portion: PortionSize) => {
    await updateMealNote(meal, buildMealText(meal, { portion }))
  }, [updateMealNote])

  const toggleMobileEdit = () => {
    if (mobileEdit) {
      setSelectionMode(false)
      setSelectedMealIds(new Set())
      setMobileMenuMeal(null)
    }
    setMobileEdit(!mobileEdit)
  }

  const handleDrop = useCallback(async (
    draggedMeal: MealieMealPlan,
    targetDate: string,
    targetType: string,
  ) => {
    if (draggedMeal.date === targetDate && draggedMeal.entryType === targetType) return
    if (!draggedMeal.recipe) return
    await deleteMeal(draggedMeal.id)
    // La note transporte les portions et le type (entrée / plat / dessert) du repas déplacé.
    await addMeal(targetDate, targetType, draggedMeal.recipe.id, undefined, draggedMeal.text || undefined)
  }, [deleteMeal, addMeal])

  // Use a ref so touch handlers always call the latest version without re-mounting the effect
  const handleDropRef = useRef(handleDrop)
  useEffect(() => { handleDropRef.current = handleDrop }, [handleDrop])

  // ── Mobile touch D&D handlers ──
  const handleMealTouchStart = useCallback((meal: MealieMealPlan, e: React.TouchEvent) => {
    const touch = e.touches[0]
    touchDragRef.current = {
      meal,
      startX: touch.clientX,
      startY: touch.clientY,
      active: false,
      longPressReady: false,
    }
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current)
    longPressTimerRef.current = setTimeout(() => {
      if (touchDragRef.current) {
        touchDragRef.current.longPressReady = true
      }
    }, 400)
  }, [])

  useEffect(() => {
    const onTouchMove = (e: TouchEvent) => {
      if (!touchDragRef.current) return
      if (!touchDragRef.current.longPressReady) return
      const touch = e.touches[0]
      const dx = touch.clientX - touchDragRef.current.startX
      const dy = touch.clientY - touchDragRef.current.startY

      if (!touchDragRef.current.active && Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) {
        touchDragRef.current.active = true
      }

      if (touchDragRef.current.active) {
        e.preventDefault() // prevent scroll during drag
        setGhostState({ meal: touchDragRef.current.meal, x: touch.clientX, y: touch.clientY })

        const el = document.elementFromPoint(touch.clientX, touch.clientY)
        const slot = el?.closest<HTMLElement>("[data-date][data-type]")
        setMobileDragOver(slot ? { date: slot.dataset.date!, type: slot.dataset.type! } : null)
      }
    }

    const onTouchEnd = (e: TouchEvent) => {
      if (!touchDragRef.current) return
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current)
        longPressTimerRef.current = null
      }
      if (touchDragRef.current.active) {
        const touch = e.changedTouches[0]
        const el = document.elementFromPoint(touch.clientX, touch.clientY)
        const slot = el?.closest<HTMLElement>("[data-date][data-type]")
        if (slot) {
          void handleDropRef.current(touchDragRef.current.meal, slot.dataset.date!, slot.dataset.type!)
        }
      } else if (!touchDragRef.current.longPressReady) {
        // Tap simple : ouvrir le menu près du tap
        const touch = e.changedTouches[0]
        mobileMenuMealRef.current?.({ meal: touchDragRef.current.meal, y: touch.clientY })
      }
      touchDragRef.current = null
      setGhostState(null)
      setMobileDragOver(null)
    }

    document.addEventListener("touchmove", onTouchMove, { passive: false })
    document.addEventListener("touchend", onTouchEnd)
    return () => {
      document.removeEventListener("touchmove", onTouchMove)
      document.removeEventListener("touchend", onTouchEnd)
    }
  }, [])

  useEffect(() => {
    if (isMobileViewport()) {
      goToTodayMobile()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="flex flex-col gap-4">
      {/* ── En-tête sticky ── */}
      <div
        className={cn(
          "sticky top-0 z-20 -mx-4 md:-mx-7",
          "bg-background/95 backdrop-blur-md",
          "px-4 pb-3 pt-5 md:px-7",
          "border-b border-border/40",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex w-full items-start justify-between gap-3 md:w-auto">
            <div>
              <h1 className="font-heading text-2xl font-bold">Planning</h1>
              <p className="mt-0.5 text-[12.5px] text-muted-foreground font-medium">
                {formatDateRange(days)}
              </p>
            </div>
            {/* Mobile : bascule lecture seule ↔ édition */}
            <Button
              variant={mobileEdit ? "default" : "outline"}
              size="sm"
              onClick={toggleMobileEdit}
              className="gap-1.5 md:hidden"
              aria-pressed={mobileEdit}
            >
              {mobileEdit ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
              {mobileEdit ? "Terminer" : "Modifier"}
            </Button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Ajouter au panier + mode sélection — groupe visuel */}
            <div className={cn(
              "flex items-center rounded-[var(--radius-lg)] border overflow-hidden",
              !mobileEdit && "hidden md:flex",
              selectionMode ? "border-primary/60 shadow-[0_0_0_1px_oklch(var(--color-primary)/0.2)]" : "border-border",
            )}>
              <button
                type="button"
                onClick={() => void handleAddToCart()}
                disabled={addingToCart || (selectionMode && selectedMealIds.size === 0)}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium transition-colors",
                  "disabled:opacity-50 disabled:cursor-not-allowed",
                  selectionMode && selectedMealIds.size > 0
                    ? "bg-primary text-primary-foreground hover:bg-primary/90"
                    : "bg-card text-foreground hover:bg-secondary",
                )}
              >
                {addingToCart ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : cartSuccess ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[oklch(0.55_0.16_145)]" />
                ) : (
                  <ShoppingCart className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {cartSuccess
                    ? "Ajouté !"
                    : selectionMode && selectedMealIds.size > 0
                      ? `Ajouter au panier (${selectedMealIds.size})`
                      : "Ajouter au panier"}
                </span>
              </button>
              <div className={cn("w-px self-stretch", selectionMode ? "bg-primary/30" : "bg-border")} />
              <button
                type="button"
                onClick={() => {
                  if (selectionMode) {
                    setSelectionMode(false)
                    setSelectedMealIds(new Set())
                  } else {
                    setSelectionMode(true)
                  }
                }}
                title={selectionMode ? "Quitter la sélection" : "Sélectionner des recettes à ajouter au panier"}
                className={cn(
                  "flex items-center justify-center px-2 py-1.5 transition-colors",
                  selectionMode
                    ? "bg-primary/10 text-primary hover:bg-primary/20"
                    : "bg-card text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                <ListChecks className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Mode kiosk */}
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => navigate("/kiosk", { state: { fromApp: true } })}
              title="Mode kiosk"
              className={cn(!mobileEdit && "hidden md:inline-flex")}
            >
              <Monitor className="h-3.5 w-3.5" />
            </Button>

            {/* Sélecteur nombre de jours */}
            <div className={cn(
              "flex items-center rounded-[var(--radius-lg)]",
              "border border-border overflow-hidden",
              "bg-card shadow-subtle",
            )}>
              {([3, 5, 7] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setNbDays(n)}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold transition-colors",
                    nbDays === n
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                >
                  {n}j
                </button>
              ))}
            </div>

            {/* Navigation temporelle */}
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon-sm" onClick={goToPrevPeriod}>
                <ChevronsLeft className="h-3.5 w-3.5" />
              </Button>
              <Button variant="outline" size="icon-sm" onClick={goToPrevDay}>
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button variant="outline" size="sm" onClick={goToToday} className="px-3">
                Aujourd'hui
              </Button>
              <Button variant="outline" size="icon-sm" onClick={goToNextDay}>
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
              <Button variant="outline" size="icon-sm" onClick={goToNextPeriod}>
                <ChevronsRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-muted-foreground/50" />
        </div>
      )}

      {(error || cartError) && (
        <div className={cn(
          "flex items-center gap-3 rounded-[var(--radius-xl)]",
          "border border-destructive/20 bg-destructive/8 p-4 text-destructive",
        )}>
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span className="text-sm">{error ?? `Panier : ${cartError}`}</span>
        </div>
      )}

      {flags.autoPlan && (
        <>
          <div className={cn(
            "flex flex-col gap-3 rounded-[var(--radius-xl)] border border-border/50 bg-card p-4 shadow-subtle",
            "md:flex-row md:items-center md:justify-between",
            !mobileEdit && "hidden md:flex",
          )}>
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-primary" />
            Planification automatique équilibrée
          </div>
          <p className="text-sm text-muted-foreground">
            Remplit les créneaux sans plat de la période affichée avec des plats ayant des données nutritionnelles,
            en visant un équilibre repas adulte standard et en limitant les répétitions récentes.
            Les entrées et desserts ne sont jamais choisis comme plat.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => void handleAutoPlan()}
          disabled={loading || autoPlanning}
          className="gap-2 self-start md:self-auto"
        >
          {autoPlanning ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          Auto-planifier
        </Button>
      </div>

      {autoPlanError && (
        <div className={cn(
          "flex items-center gap-3 rounded-[var(--radius-xl)]",
          "border border-destructive/20 bg-destructive/8 p-4 text-destructive",
        )}>
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span className="text-sm">{autoPlanError}</span>
        </div>
      )}

      {autoPlanInfo && !autoPlanError && (
        <div className={cn(
          "flex items-center gap-3 rounded-[var(--radius-xl)]",
          "border border-[oklch(0.82_0.08_150)] bg-[oklch(0.97_0.03_150)] p-4 text-[oklch(0.38_0.10_145)]",
          "dark:border-[oklch(0.33_0.06_150)] dark:bg-[oklch(0.22_0.03_150)] dark:text-[oklch(0.76_0.10_145)]",
        )}>
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span className="text-sm">{autoPlanInfo}</span>
            </div>
          )}
        </>
      )}

      {!loading && !error && (
        <>
          {/* ── Vue mobile : cartes verticales ── */}
          <div className="flex flex-col gap-3 md:hidden">
            {mobileDays.map((date) => {
              const isToday = new Date().toDateString() === date.toDateString()
              const dayLabel = DAY_LABELS[date.getDay()]
              return (
                <div
                  key={date.toISOString()}
                  className={cn(
                    "rounded-[var(--radius-xl)] border overflow-hidden",
                    isToday ? "border-primary/40 shadow-warm" : "border-border/50 shadow-subtle",
                  )}
                >
                  <div className={cn(
                    "flex items-center justify-between gap-2 px-4 py-2.5 text-sm font-bold",
                    isToday
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-foreground",
                  )}>
                    <span>
                      <span className="text-[10px] font-bold uppercase tracking-[0.10em] mr-2 opacity-60">{dayLabel}</span>
                      {formatDayDate(date)}
                    </span>
                    {renderDayCalories(date)}
                  </div>
                  <div className="grid grid-cols-2 divide-x divide-border/40">
                    {mealTypes.map(({ key, label, color }) => {
                      const dateStr = formatDate(date)
                      const meals = getMeals(date, key)
                      const isDropTarget = mobileDragOver?.date === dateStr && mobileDragOver.type === key
                      return (
                        <div
                          key={key}
                          data-date={dateStr}
                          data-type={key}
                          className={cn(
                            color,
                            "border-t border-border/40",
                            isDropTarget && "ring-2 ring-inset ring-primary/40 bg-primary/6",
                          )}
                        >
                          <div className="px-3 pt-2 pb-1">
                            <span className="text-[9.5px] font-bold uppercase tracking-[0.10em] text-muted-foreground/60">
                              {label}
                            </span>
                          </div>
                          <MobileMealSection
                            meals={meals}
                            lastMeals={getLastMeals(date, key, 3)}
                            onAdd={(course) => handleAddMeal(dateStr, key, course)}
                            onSelectLeftover={(meal) => void handleLeftoverSelect(date, key, meal)}
                            onMealTouchStart={handleMealTouchStart}
                            servingsEnabled={flags.servings}
                            selectionMode={selectionMode}
                            selectedMealIds={selectedMealIds}
                            onToggleSelect={toggleMealSelection}
                            guestHistory={guestHistory}
                            readOnly={!mobileEdit}
                            onMealTap={(meal) => {
                              const slug = meal.recipe?.slug
                              if (slug) setPreviewRecipe({ slug, targetServings: getMealServings(meal) })
                            }}
                            onPortionChange={flags.nutrition ? (meal, portion) => void handlePortionChange(meal, portion) : undefined}
                          />
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          {/* ── Vue desktop : tableau ── */}
          <div className={cn(
            "hidden md:block overflow-x-auto",
            "rounded-[var(--radius-xl)] border border-border/50",
            "shadow-subtle",
          )}>
            <table className="w-full border-collapse text-sm table-fixed">
              <thead>
                <tr>
                  <th className={cn(
                    "w-[80px] border-b border-r border-border/50 bg-secondary/60",
                    "px-3 py-2.5 text-left",
                  )} />
                  {days.map((date) => {
                    const isToday = new Date().toDateString() === date.toDateString()
                    const dayLabel = DAY_LABELS[date.getDay()]
                    return (
                      <th
                        key={date.toISOString()}
                        className={cn(
                          "border-b border-r border-border/50 px-2 py-2.5 text-center font-semibold",
                          isToday
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary/60 text-foreground",
                        )}
                      >
                        <div className="text-[9.5px] font-bold uppercase tracking-[0.10em] opacity-60">
                          {dayLabel}
                        </div>
                        <div className="text-[13px] font-bold mt-0.5">{formatDayDate(date)}</div>
                        {renderDayCalories(date, "mt-0.5 block text-[10.5px]")}
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {mealTypes.map(({ key, label, color, borderColor }) => (
                  <tr key={key}>
                    <td className={cn(
                      "border-b border-r border-border/50 bg-secondary/60",
                      "px-3 py-2 align-middle w-[80px]",
                    )}>
                      <span className="text-[9.5px] font-bold uppercase tracking-[0.10em] text-muted-foreground/60">
                        {label}
                      </span>
                    </td>
                    {days.map((date) => {
                      const dateStr = formatDate(date)
                      const meals = getMeals(date, key)
                      const lastMeals = getLastMeals(date, key, 3)
                      return (
                        <MealCell
                          key={date.toISOString()}
                          meals={meals}
                          lastMeals={lastMeals}
                          onAdd={(course) => handleAddMeal(dateStr, key, course)}
                          onDelete={(id) => void handleDeleteMeal(id)}
                          onSelectLeftover={(meal) => void handleLeftoverSelect(date, key, meal)}
                          onNote={handleOpenNote}
                          colorClass={cn(color, "border-b border-r", borderColor)}
                          date={dateStr}
                          entryType={key}
                          onDrop={handleDrop}
                          onView={(meal) => {
                            const slug = meal.recipe?.slug
                            if (!slug) return
                            setPreviewRecipe({
                              slug,
                              targetServings: getMealServings(meal),
                            })
                          }}
                          onServingsChange={(meal, servings) => void handleServingsChange(meal, servings)}
                          servingsEnabled={flags.servings}
                          onPortionChange={flags.nutrition ? (meal, portion) => void handlePortionChange(meal, portion) : undefined}
                          selectionMode={selectionMode}
                          selectedMealIds={selectedMealIds}
                          onToggleSelect={toggleMealSelection}
                          guestHistory={guestHistory}
                        />
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── Ghost de drag mobile ── */}
      {ghostState && createPortal(
        <div
          className={cn(
            "fixed pointer-events-none z-50",
            "flex items-center gap-2 p-2 pr-3",
            "max-w-[200px] rounded-[var(--radius-lg)] overflow-hidden",
            "bg-card border border-primary/50 shadow-xl opacity-90",
          )}
          style={{
            left: ghostState.x - 100,
            top: ghostState.y - 28,
            transform: "rotate(2deg) scale(1.03)",
          }}
        >
          {ghostState.meal.recipe && (
            <img
              src={recipeImageUrl(ghostState.meal.recipe, "min-original")}
              alt=""
              className="h-10 w-10 shrink-0 rounded-[var(--radius-md)] object-cover"
            />
          )}
          <span className="text-[12px] font-medium leading-snug line-clamp-2">
            {ghostState.meal.recipe?.name ?? ghostState.meal.title ?? "Repas"}
          </span>
        </div>,
        document.body,
      )}

      {mobileMenuMeal && (() => {
        const MENU_HEIGHT = 160
        const MARGIN = 8
        const viewportH = window.innerHeight
        const showAbove = mobileMenuMeal.y + MENU_HEIGHT + MARGIN > viewportH
        const posStyle: React.CSSProperties = showAbove
          ? { bottom: viewportH - mobileMenuMeal.y + MARGIN }
          : { top: mobileMenuMeal.y + MARGIN }
        return (
          <div
            className="fixed inset-0 z-40"
            onClick={() => setMobileMenuMeal(null)}
          >
            <div
              className={cn(
                "absolute left-4 right-4 mx-auto max-w-xs",
                "rounded-[var(--radius-xl)]",
                "bg-card border border-border/50 shadow-xl overflow-hidden",
              )}
              style={posStyle}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-border/40">
                <p className="text-sm font-semibold line-clamp-1">
                  {mobileMenuMeal.meal.recipe?.name ?? mobileMenuMeal.meal.title ?? "Repas"}
                </p>
              </div>
              <div className="flex flex-col">
                {mobileMenuMeal.meal.recipe?.slug && (
                  <button
                    type="button"
                    onClick={() => {
                      const slug = mobileMenuMeal.meal.recipe?.slug
                      if (!slug) return
                      setPreviewRecipe({
                        slug,
                        targetServings: getMealServings(mobileMenuMeal.meal),
                      })
                      setMobileMenuMeal(null)
                    }}
                    className="flex items-center gap-3 px-4 py-3.5 text-sm hover:bg-secondary transition-colors"
                  >
                    <Eye className="h-4 w-4 text-muted-foreground" />
                    Voir la recette
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { handleOpenNote(mobileMenuMeal.meal); setMobileMenuMeal(null) }}
                  className="flex items-center gap-3 px-4 py-3.5 text-sm hover:bg-secondary transition-colors"
                >
                  {getMealVisibleNote(mobileMenuMeal.meal)
                    ? <MessageSquare className="h-4 w-4 text-primary/70" />
                    : <MessageSquarePlus className="h-4 w-4 text-muted-foreground" />
                  }
                  Note et invités
                </button>
                <button
                  type="button"
                  onClick={() => { void handleDeleteMeal(mobileMenuMeal.meal.id); setMobileMenuMeal(null) }}
                  className="flex items-center gap-3 px-4 py-3.5 text-sm text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                  Supprimer du planning
                </button>
                <button
                  type="button"
                  onClick={() => setMobileMenuMeal(null)}
                  className="flex items-center justify-center px-4 py-3 text-sm text-muted-foreground border-t border-border/40 hover:bg-secondary transition-colors"
                >
                  Annuler
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* ── Dialog note ── */}
      <Dialog open={noteDialog !== null} onOpenChange={(v) => { if (!v) setNoteDialog(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading text-base">Note et invités</DialogTitle>
            <p className="text-sm text-muted-foreground">
              {noteDialog?.meal.recipe?.name ?? noteDialog?.meal.title ?? "Repas"}
            </p>
          </DialogHeader>
          <textarea
            autoFocus
            rows={3}
            placeholder="Ex : prévoir une portion sans viande…"
            value={noteDialog?.value ?? ""}
            onChange={(e) => setNoteDialog((prev) => prev ? { ...prev, value: e.target.value } : null)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void handleSaveNote() }}
            className={cn(
              "flex w-full rounded-[var(--radius-lg)] border border-input bg-card",
              "px-3.5 py-2.5 text-sm placeholder:text-muted-foreground/60",
              "focus-visible:outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring/30",
              "resize-none transition-[border-color,box-shadow] duration-150",
            )}
          />
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Invités</label>
            <GuestsInput
              value={noteDialog?.guests ?? []}
              onChange={(guests) => setNoteDialog((prev) => prev ? { ...prev, guests } : null)}
              suggestions={guestHistory.map((g) => g.name)}
            />
            {noteDialog && previousTastingsFor(
              guestHistory,
              noteDialog.meal.recipeId ?? noteDialog.meal.recipe?.id,
              noteDialog.meal.date,
              noteDialog.guests,
              noteDialog.meal.id,
            ).map((w) => (
              <p key={w.name} className="text-xs font-medium text-amber-700 dark:text-amber-400">
                ⚠ {tastingWarning(w)}
              </p>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setNoteDialog(null)}>
              Annuler
            </Button>
            <Button size="sm" onClick={() => void handleSaveNote()}>
              Enregistrer
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <RecipePickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onSelect={handleRecipeSelect}
        onSelectBatch={(recipe, entry) => void handleBatchSelect(recipe, entry)}
        course={pendingSlot?.course}
      />

      <RecipeDetailModal
        slug={previewRecipe?.slug ?? null}
        targetServings={previewRecipe?.targetServings}
        onOpenChange={handlePreviewOpenChange}
      />
    </div>
  )
}
