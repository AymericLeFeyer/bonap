import type { RecipeDetailsDraft, RecipeDetailsRequest } from "../../domain/recipe/services/IRecipeDetailsSource.ts"
import type { RecipeFormIngredient } from "../../shared/types/mealie.ts"
import { parseIngredientRegex } from "../../shared/utils/ingredientParser.ts"

export const IMAGINE_SYSTEM_PROMPT = `Tu es un cuisinier français. On te donne le nom d'une recette (et parfois sa description et son nombre de portions).
Écris une recette plausible et classique correspondant à ce nom, en français.
Réponds UNIQUEMENT avec un objet JSON valide, sans markdown ni explication, de cette forme exacte :
{"servings":4,"prepMinutes":15,"cookMinutes":30,"ingredients":[{"quantity":"200","unit":"g","food":"farine","note":""}],"instructions":["Étape 1…","Étape 2…"]}
Règles :
- quantity : nombre seul ("200", "0.5", "2") ou "" ; unit : "g", "kg", "ml", "cl", "l", "cuillère à soupe", "cuillère à café", "pincée", "gousse"… ou "" pour une pièce.
- food : nom de l'aliment seul, au singulier si possible, sans quantité ni unité ; note : précision facultative ("émincé", "à température ambiante").
- Quantités pour le nombre de portions demandé (4 par défaut).
- 3 à 10 étapes courtes, une action principale par étape.`

export function buildImaginePrompt(request: RecipeDetailsRequest): string {
  const lines = [`Recette : ${request.name.trim()}`]
  if (request.description?.trim()) lines.push(`Description : ${request.description.trim().slice(0, 800)}`)
  if (request.servings && request.servings > 0) lines.push(`Portions : ${request.servings}`)
  return lines.join("\n")
}

function asText(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : ""
}

function asPositiveNumber(value: unknown): number | undefined {
  const number = typeof value === "number" ? value : Number.parseFloat(asText(value))
  return Number.isFinite(number) && number > 0 ? Math.round(number) : undefined
}

function toIngredient(raw: unknown): RecipeFormIngredient | null {
  if (typeof raw === "string") {
    const parsed = parseIngredientRegex(raw)
    return parsed.food ? parsed : null
  }
  if (!raw || typeof raw !== "object") return null
  const item = raw as Record<string, unknown>
  const food = asText(item.food)
  if (!food) return null
  return { quantity: asText(item.quantity).replace(",", "."), unit: asText(item.unit), food, note: asText(item.note) }
}

/** Lit la réponse JSON de l'IA ; lève une erreur si elle est inexploitable. */
export function parseImagineResponse(raw: string, request: RecipeDetailsRequest): RecipeDetailsDraft {
  const match = raw.match(/\{[\s\S]*\}/)
  if (!match) throw new Error("Réponse de l'IA illisible")
  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(match[0]) as Record<string, unknown>
  } catch {
    throw new Error("Réponse de l'IA illisible")
  }
  const ingredients = (Array.isArray(parsed.ingredients) ? parsed.ingredients : [])
    .map(toIngredient)
    .filter((ingredient): ingredient is RecipeFormIngredient => ingredient !== null)
  const instructions = (Array.isArray(parsed.instructions) ? parsed.instructions : [])
    .map(asText)
    .filter(Boolean)
  if (ingredients.length === 0 && instructions.length === 0) throw new Error("L'IA n'a proposé ni ingrédient ni étape")
  return {
    origin: "ai",
    title: request.name.trim(),
    ingredients,
    instructions,
    servings: asPositiveNumber(parsed.servings),
    prepMinutes: asPositiveNumber(parsed.prepMinutes),
    cookMinutes: asPositiveNumber(parsed.cookMinutes),
  }
}

/** « 1h30 », « 45 min », « PT20M » → minutes. */
export function parseLooseMinutes(value: string | undefined): number | undefined {
  const text = (value ?? "").trim()
  if (!text) return undefined
  const iso = text.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/i)
  if (iso) return asPositiveNumber(Number(iso[1] ?? 0) * 60 + Number(iso[2] ?? 0))
  const hours = text.match(/(\d+)\s*h/i)
  const minutes = text.match(/(\d+)\s*(?:min|m\b)/i) ?? text.match(/h\s*(\d+)/i)
  const total = (hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0)
  if (total > 0) return total
  return asPositiveNumber(text)
}
