import { ExternalLink, Globe, Loader2, Sparkles } from "lucide-react"
import type { RecipeDetailsDraft, RecipeDetailsRequest } from "../../domain/recipe/services/IRecipeDetailsSource.ts"
import { llmConfigService } from "../../infrastructure/llm/LLMConfigService.ts"
import { useGenerateRecipeDetails } from "../hooks/useGenerateRecipeDetails.ts"
import { Button } from "./ui/button.tsx"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog.tsx"

function ingredientLabel({ quantity, unit, food, note }: RecipeDetailsDraft["ingredients"][number]): string {
  return [quantity, unit, food, note && `(${note})`].filter(Boolean).join(" ")
}

function DraftCard({ draft, onUse }: { draft: RecipeDetailsDraft; onUse: () => void }) {
  return (
    <div className="space-y-2 rounded-[var(--radius-xl)] border border-border/60 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{draft.title}</p>
          <p className="text-xs text-muted-foreground">
            {draft.ingredients.length} ingrédient{draft.ingredients.length > 1 ? "s" : ""} · {draft.instructions.length} étape{draft.instructions.length > 1 ? "s" : ""}
            {draft.servings ? ` · ${draft.servings} portions` : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {draft.url && (
            <Button asChild variant="ghost" size="icon-sm" title="Voir la page source">
              <a href={draft.url} target="_blank" rel="noreferrer noopener">
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          )}
          <Button type="button" size="sm" onClick={onUse}>Utiliser</Button>
        </div>
      </div>
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none">Aperçu</summary>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
          {draft.ingredients.map((ingredient, index) => <li key={index}>{ingredientLabel(ingredient)}</li>)}
        </ul>
        <ol className="mt-2 list-decimal space-y-1 pl-4">
          {draft.instructions.map((step, index) => <li key={index}>{step}</li>)}
        </ol>
      </details>
    </div>
  )
}

/**
 * Complète une recette sans ingrédients ni étapes : recettes du même nom sur
 * internet (Marmiton) ou recette imaginée par l'IA. « Utiliser » remplit le
 * formulaire ; rien n'est enregistré avant « Enregistrer ».
 */
export function RecipeDetailsAiDialog({
  open,
  onOpenChange,
  request,
  onUse,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  request: RecipeDetailsRequest
  onUse: (draft: RecipeDetailsDraft) => void
}) {
  const { drafts, loading, error, run, reset } = useGenerateRecipeDetails()
  const aiConfigured = llmConfigService.isConfigured()

  const handleOpenChange = (value: boolean) => {
    if (!value) reset()
    onOpenChange(value)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            Compléter « {request.name} »
          </DialogTitle>
          <DialogDescription>
            Ingrédients et étapes trouvés sur internet ou imaginés par l'IA. Ils remplissent la fiche, que vous
            pourrez relire avant d'enregistrer. Ce qui est déjà saisi est conservé.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="gap-1.5"
            onClick={() => void run("web", request)}
            disabled={loading !== null}
          >
            {loading === "web" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
            Chercher sur internet
          </Button>
          <Button
            type="button"
            variant="outline"
            className="gap-1.5"
            onClick={() => void run("ai", request)}
            disabled={loading !== null || !aiConfigured}
            title={aiConfigured ? undefined : "Configurez une IA dans les Paramètres"}
          >
            {loading === "ai" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Laisser l'IA imaginer
          </Button>
        </div>
        {!aiConfigured && (
          <p className="text-xs text-muted-foreground">
            « Laisser l'IA imaginer » demande un fournisseur d'IA configuré dans les Paramètres.
          </p>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        {drafts.length > 0 && (
          <div className="-mx-1 min-h-0 flex-1 space-y-2 overflow-y-auto px-1">
            {drafts.map((draft, index) => (
              <DraftCard
                key={`${draft.url ?? draft.title}-${index}`}
                draft={draft}
                onUse={() => {
                  onUse(draft)
                  handleOpenChange(false)
                }}
              />
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
