import type { RecipeFormIngredient } from "../types/mealie.ts"

// Parseur d'ingrédients en texte libre (« 200 g de farine »), sans IA.
// Utilisé par l'import de recettes (Explorer) et la complétion IA d'une fiche.

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#149;|&bull;/gi, '•')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&agrave;/gi, 'à')
    .replace(/&acirc;/gi, 'â')
    .replace(/&ccedil;/gi, 'ç')
    .replace(/&eacute;/gi, 'é')
    .replace(/&egrave;/gi, 'è')
    .replace(/&ecirc;/gi, 'ê')
    .replace(/&euml;/gi, 'ë')
    .replace(/&icirc;/gi, 'î')
    .replace(/&iuml;/gi, 'ï')
    .replace(/&ocirc;/gi, 'ô')
    .replace(/&ugrave;/gi, 'ù')
    .replace(/&ucirc;/gi, 'û')
}

// Fallback regex: "4 cuisses de poulet" → { quantity: "4", unit: "", food: "cuisses de poulet" }
export function parseIngredientRegex(raw: string): RecipeFormIngredient {
  const cleaned = decodeHtmlEntities(raw)
    .replace(/^\s*(?:•|&#149;|&bull;)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()

  const normalizedFractions = cleaned
    .replace(/\u00BC/g, '1/4')
    .replace(/\u00BD/g, '1/2')
    .replace(/\u00BE/g, '3/4')

  // Extract numeric quantity at the beginning: 600, 1/2, 1,5, 1.5
  const qtyMatch = normalizedFractions.match(/^(\d+(?:[.,]\d+)?(?:\/\d+)?)\s*(.*)$/)
  if (!qtyMatch) {
    return { quantity: '', unit: '', food: cleaned, note: '' }
  }

  const quantity = qtyMatch[1].replace(',', '.')
  let rest = (qtyMatch[2] ?? '').trim()

  // Common in French recipes: "1/2 de cuillerée à café ..."
  // Remove the linker before unit detection.
  rest = rest.replace(/^(?:de\s+|d['’]\s*)/i, '')

  // Common French cooking units (with plural variants)
  const unitRegexes: Array<{ re: RegExp; unit: string }> = [
    { re: /^cuill(?:e|é|è)r(?:e|é|è)e?s?\s+(?:a|à)\s+soupes?(?=$|\s|[),;:.])/i, unit: 'cuillère à soupe' },
    { re: /^cuill(?:e|é|è)r(?:e|é|è)e?s?\s+(?:a|à)\s+caf(?:e|é)s?(?=$|\s|[),;:.])/i, unit: 'cuillère à café' },
    { re: /^c\.?(?:\s*)(?:a|à)\.?(?:\s*)s(?:oupe)?\.?(?=$|\s|[),;:.])/i, unit: 'cuillère à soupe' },
    { re: /^c\.?(?:\s*)(?:a|à)\.?(?:\s*)c(?:af(?:e|é))?\.?(?=$|\s|[),;:.])/i, unit: 'cuillère à café' },
    { re: /^c\.?(?:\s*)a\.?(?:\s*)s\.?(?=$|\s|[),;:.])/i, unit: 'cuillère à soupe' },
    { re: /^c\.?(?:\s*)a\.?(?:\s*)c\.?(?=$|\s|[),;:.])/i, unit: 'cuillère à café' },
    { re: /^cs\b/i, unit: 'cuillère à soupe' },
    { re: /^cc\b/i, unit: 'cuillère à café' },
    { re: /^gousses?\b/i, unit: 'gousse' },
    { re: /^pinc(?:e|é)es?(?=$|\s|[),;:.])/i, unit: 'pincée' },
    { re: /^(kg|g|mg|l|cl|ml)\b/i, unit: '' },
  ]

  let unit = ''
  for (const { re, unit: normalized } of unitRegexes) {
    const m = rest.match(re)
    if (!m) continue
    unit = normalized || m[1].toLowerCase()
    rest = rest.slice(m[0].length).trim()
    break
  }

  // Remove French connectors before ingredient name: de, d', du, des, la, le, l'
  rest = rest
    .replace(/^(?:de|du|des|la|le)\s+/i, '')
    .replace(/^d['’]\s*/i, '')
    .replace(/^l['’]\s*/i, '')
    .trim()

  return {
    quantity,
    unit,
    food: rest || cleaned,
    note: '',
  }
}
