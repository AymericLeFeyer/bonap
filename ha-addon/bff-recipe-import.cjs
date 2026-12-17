'use strict'

// Règles de complétude d'une recette importée depuis une page web.
//
// Certaines pages déclarent une recette en JSON-LD sans ses étapes
// (`recipeInstructions: []`, ex. papillesetpupilles.fr — issue #207). La prendre
// telle quelle crée une recette vide dans Mealie : on la garde comme base
// partielle et on cherche les étapes ailleurs (extracteurs, IA, scraper Mealie).

const MIN_INGREDIENTS = 2

function nonEmptyList(value) {
  return Array.isArray(value) && value.some(v => typeof v === 'string' && v.trim())
}

/** Vrai si la recette a un nom, au moins deux ingrédients et au moins une étape. */
function isCompleteRecipe(recipe) {
  if (!recipe || typeof recipe.name !== 'string' || !recipe.name.trim()) return false
  const ingredients = Array.isArray(recipe.ingredients)
    ? recipe.ingredients.filter(i => typeof i === 'string' && i.trim())
    : []
  return ingredients.length >= MIN_INGREDIENTS && nonEmptyList(recipe.steps)
}

// Une quantité chiffrée (« 125 g », « 1 ½ ») : sans elle, une liste ne donne
// que des noms d'aliments (le JSON-LD de papillesetpupilles.fr, issue #207).
const QUANTITY_RE = /[0-9½¼¾⅓⅔]/

function hasQuantities(list) {
  return Array.isArray(list) && list.some(i => typeof i === 'string' && QUANTITY_RE.test(i))
}

function filledCount(list) {
  return Array.isArray(list) ? list.filter(i => typeof i === 'string' && i.trim()).length : 0
}

/**
 * Faut-il garder les ingrédients de `partial` plutôt que ceux de `fallback` ?
 * Oui s'ils sont assez nombreux, sauf si ce ne sont que des noms alors que
 * `fallback` donne les quantités.
 */
function preferPartialIngredients(partialList, fallbackList) {
  if (filledCount(partialList) === 0) return false
  if (filledCount(fallbackList) < MIN_INGREDIENTS) return true
  if (filledCount(partialList) < MIN_INGREDIENTS) return false
  return hasQuantities(partialList) || !hasQuantities(fallbackList)
}

function isFilled(value) {
  if (Array.isArray(value)) return nonEmptyList(value)
  if (typeof value === 'string') return value.trim() !== ''
  return value !== undefined && value !== null
}

/**
 * Complète `fallback` (recette trouvée par une autre méthode) avec les champs
 * renseignés de `partial` (données structurées de la page, plus fiables quand
 * elles existent). Pour les ingrédients, voir `preferPartialIngredients`.
 */
function mergeRecipes(partial, fallback) {
  if (!partial) return fallback
  if (!fallback) return partial
  const merged = { ...fallback }
  for (const [key, value] of Object.entries(partial)) {
    if (key === 'ingredients') {
      if (preferPartialIngredients(value, merged.ingredients)) merged.ingredients = value
      continue
    }
    if (isFilled(value)) merged[key] = value
  }
  return merged
}

// ─── Texte envoyé à l'IA ─────────────────────────────────────────────────────

const LLM_TEXT_LENGTH = 6000
const LLM_TEXT_LEAD = 200
// « 125 g », « 3 cuillères », « 1 pincée »… : signe d'une vraie liste d'ingrédients.
const QUANTITY_LINE_RE = /\b\d+(?:[.,]\d+)?\s*(?:g|kg|mg|ml|cl|dl|l|cuill|c\.|pinc|gousse|tranche|botte|brin|feuille|verre|tasse|sachet)/gi

function quantityScore(text) {
  return (text.match(QUANTITY_LINE_RE) || []).length
}

/**
 * Extrait de la page à envoyer à l'IA. Le premier mot-clé venu tombe souvent
 * dans le menu (« Recettes », « Ingrédients ») : on part du mot « ingrédients »
 * suivi du plus de quantités, sinon du premier mot-clé de recette (issue #207).
 */
function recipeTextForLlm(fullText) {
  let best = -1
  let bestScore = 1
  for (const m of fullText.matchAll(/ingr[eé]dients?/gi)) {
    const score = quantityScore(fullText.slice(m.index, m.index + 1000))
    if (score > bestScore) {
      best = m.index
      bestScore = score
    }
  }
  if (best < 0) best = fullText.search(/ingr[eé]dient|pr[eé]paration|[eé]tape|recette|portions?|personnes?/i)
  const start = best > LLM_TEXT_LEAD ? best - LLM_TEXT_LEAD : 0
  return fullText.slice(start, start + LLM_TEXT_LENGTH)
}

module.exports = { isCompleteRecipe, mergeRecipes, preferPartialIngredients, recipeTextForLlm, MIN_INGREDIENTS }
