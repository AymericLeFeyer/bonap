'use strict'

// Fonctions pures du BFF TRMNL : lecture des marqueurs Bonap dans la note d'un
// repas, calories, emoji. Miroir de src/shared/utils/{mealText,calorie,mealCalories}.ts.

const SLOT_HOURS = { breakfast: 8, lunch: 12, side: 15, dinner: 20 }
const SLOT_LABELS = { breakfast: 'Petit-déjeuner', lunch: 'Déjeuner', side: 'Accompagnement', dinner: 'Dîner' }
/** Créneaux toujours affichés, même vides. */
const DEFAULT_SLOTS = ['lunch', 'dinner']
const COURSE_ORDER = { entree: 0, plat: 1, dessert: 2 }
const PORTION_FACTORS = { small: 0.85, normal: 1, large: 1.15 }
/** Repas à l'extérieur : forfait kcal (miroir de EATING_OUT_* dans mealCalories.ts). */
const EATING_OUT_SLUGS = ['resto', 'on-est-invites']
const EATING_OUT_KCAL = 1500
const EMOJI_KEY = 'bonap_emoji'

/** Place dans le repas ([c:…]) et taille de portion ([p:…]) écrites par Bonap dans la note. */
function decodeMealText(text) {
  let rest = text ?? ''
  let course = 'plat'
  let portion = 'normal'
  for (;;) {
    const m = rest.match(/^\[([bgscp]):([^\]]*)\]/)
    if (!m) break
    const [whole, key, value] = m
    if (key === 'c') {
      if (!(value in COURSE_ORDER)) break
      course = value
    } else if (key === 'p') {
      if (value !== 'small' && value !== 'large') break
      portion = value
    } else if (key === 's' && !/^\d+$/.test(value)) break
    rest = rest.slice(whole.length)
  }
  return { course, portion, note: rest.trim() }
}

/** Kcal par portion (tag calorie-N, ou forfait resto / invités) × taille de portion ; null si inconnues. */
function mealCalories(meal) {
  const tag = (meal.recipe?.tags ?? []).find(t => t.slug?.startsWith('calorie-'))
  const base = tag
    ? Number(tag.slug.slice('calorie-'.length))
    : EATING_OUT_SLUGS.includes(meal.recipe?.slug) ? EATING_OUT_KCAL : null
  if (base === null || !Number.isFinite(base)) return null
  return Math.round(base * PORTION_FACTORS[decodeMealText(meal.text).portion])
}

/** URL Twemoji (SVG) : l'écran n'a pas forcément de police emoji. */
function emojiImageUrl(emoji) {
  if (!emoji) return ''
  const points = [...emoji].map(c => c.codePointAt(0).toString(16))
  const code = (emoji.includes('‍') ? points : points.filter(p => p !== 'fe0f')).join('-')
  return `https://cdn.jsdelivr.net/gh/jdecked/twemoji@latest/assets/svg/${code}.svg`
}

function recipeEmoji(recipe) {
  return recipe?.extras?.[EMOJI_KEY] || ''
}

function mealName(meal) {
  return (meal.recipe?.name || meal.title || decodeMealText(meal.text).note || '').trim()
}

/**
 * Regroupe les repas d'un jour par créneau. Déjeuner et dîner sont toujours
 * présents (empty: true si rien n'est prévu). Le repas principal d'un créneau
 * est le plat ; les entrées / desserts sont listés à part.
 * `details` : slug → recette complète (pour l'emoji des plats sans image).
 * `imageIds` : ids des recettes dont l'image existe vraiment dans Mealie (le
 * champ `image` vaut souvent null même quand le fichier est là). Absent = on
 * se fie au champ `image`.
 */
function buildSlots(meals, { mealieUrl, details = {}, imageIds } = {}) {
  const bySlot = {}
  for (const slot of DEFAULT_SLOTS) bySlot[slot] = []
  for (const meal of meals) (bySlot[meal.entryType] ??= []).push(meal)

  return Object.keys(bySlot)
    .sort((a, b) => (SLOT_HOURS[a] ?? 12) - (SLOT_HOURS[b] ?? 12))
    .map(type => {
      const entries = bySlot[type]
        .map(meal => ({ meal, course: decodeMealText(meal.text).course }))
        .sort((a, b) => COURSE_ORDER[a.course] - COURSE_ORDER[b.course])
      const label = SLOT_LABELS[type] ?? type
      if (entries.length === 0) {
        return { type, label, empty: true, name: '', calories: null, calories_label: '', image_url: '', emoji: '', emoji_url: '', others: [] }
      }
      const main = (entries.find(e => e.course === 'plat') ?? entries[0]).meal
      const recipe = main.recipe ?? {}
      const hasImage = Boolean(recipe.id && (imageIds ? imageIds.has(recipe.id) : recipe.image))
      const emoji = hasImage ? '' : recipeEmoji(details[recipe.slug])
      const calories = mealCalories(main)
      return {
        type,
        label,
        empty: false,
        name: mealName(main),
        calories,
        calories_label: calories === null ? '' : `${calories} kcal`,
        image_url: hasImage ? `${mealieUrl}/api/media/recipes/${recipe.id}/images/min-original.webp` : '',
        emoji,
        emoji_url: emojiImageUrl(emoji),
        others: entries.filter(e => e.meal !== main).map(e => mealName(e.meal)).filter(Boolean),
      }
    })
}

module.exports = {
  SLOT_HOURS,
  SLOT_LABELS,
  decodeMealText,
  mealCalories,
  emojiImageUrl,
  recipeEmoji,
  buildSlots,
}
