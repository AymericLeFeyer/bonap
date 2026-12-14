'use strict'

// Dates et heures affichées à l'heure locale (le conteneur tourne en UTC par défaut).
process.env.TZ ||= 'Europe/Paris'

const express = require('express')
const fs = require('fs')
const { SLOT_HOURS, SLOT_LABELS, buildSlots, mealCalories, recipeEmoji, emojiImageUrl } = require('./meals')

// --- Config ---
// Si /data/options.json existe (HA addon), on lit les valeurs dedans
if (fs.existsSync('/data/options.json')) {
  try {
    const opts = JSON.parse(fs.readFileSync('/data/options.json', 'utf8'))
    if (opts.mealie_url) process.env.MEALIE_URL = opts.mealie_url
    if (opts.mealie_token) process.env.MEALIE_TOKEN = opts.mealie_token
  } catch (e) {
    console.error('[BFF] Failed to read /data/options.json:', e.message)
  }
}

const MEALIE_URL = (process.env.MEALIE_URL ?? 'http://localhost:9000').replace(/\/$/, '')
const MEALIE_TOKEN = process.env.MEALIE_TOKEN ?? ''
const PORT = parseInt(process.env.PORT ?? '3001', 10)

// --- Constants ---
const DAYS_FR = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
const MONTHS_FR = ['jan.', 'fév.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sep.', 'oct.', 'nov.', 'déc.']

// --- Helpers ---
const pad = n => String(n).padStart(2, '0')

function toDateStr(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function formatTime(d) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function addDays(d, n) {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}

function formatDisplay(dateStr) {
  const d = new Date(dateStr + 'T12:00:00')
  return `${DAYS_FR[d.getDay()].slice(0, 3)}. ${d.getDate()} ${MONTHS_FR[d.getMonth()]}`
}

function formatLabel(dateStr, offsetFromToday) {
  if (offsetFromToday === 0) return "Aujourd'hui"
  if (offsetFromToday === 1) return 'Demain'
  const d = new Date(dateStr + 'T12:00:00')
  return DAYS_FR[d.getDay()]
}

function formatIngredient(ing) {
  if (ing.display) return ing.display
  const qty = ing.quantity != null ? `${ing.quantity} ` : ''
  const unit = ing.unit?.name ? `${ing.unit.name} ` : ''
  const food = ing.food?.name ?? ing.note ?? ''
  return `${qty}${unit}${food}`.trim()
}

async function fetchMealie(path) {
  const res = await fetch(`${MEALIE_URL}${path}`, {
    headers: { Authorization: `Bearer ${MEALIE_TOKEN}` }
  })
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText)
    throw new Error(`Mealie ${res.status} on ${path}: ${text}`)
  }
  return res.json()
}

// Recettes complètes (pour l'emoji des plats sans image : le planning ne renvoie pas les extras).
// Clé slug, invalidée par dateUpdated.
const recipeCache = new Map()

async function fetchRecipe(summary) {
  const cached = recipeCache.get(summary.slug)
  if (cached && cached.dateUpdated === summary.dateUpdated) return cached.recipe
  const recipe = await fetchMealie(`/api/recipes/${encodeURIComponent(summary.slug)}`)
  recipeCache.set(summary.slug, { dateUpdated: summary.dateUpdated, recipe })
  return recipe
}

function recipeImageUrl(id) {
  return `${MEALIE_URL}/api/media/recipes/${id}/images/min-original.webp`
}

// Existence du fichier image, clé id + dateUpdated. Le champ `image` de Mealie
// vaut souvent null alors que l'image existe : on interroge le fichier.
// HEAD renvoie 404 sur Mealie, d'où un GET limité au premier octet.
const imageCache = new Map()

async function recipeHasImage(recipe) {
  if (!recipe?.id) return false
  if (recipe.image) return true
  const key = `${recipe.id}|${recipe.dateUpdated ?? ''}`
  if (imageCache.has(key)) return imageCache.get(key)
  let ok = false
  try {
    const res = await fetch(recipeImageUrl(recipe.id), {
      headers: { Authorization: `Bearer ${MEALIE_TOKEN}`, Range: 'bytes=0-0' },
    })
    ok = res.ok && (res.headers.get('content-type') ?? '').startsWith('image/')
    await res.body?.cancel()
  } catch (err) {
    console.error('[BFF] image', recipe.id, err.message)
    return false // pas mis en cache : on réessaiera
  }
  imageCache.set(key, ok)
  return ok
}

/** Ids des recettes ayant une image + détails (emoji) de celles qui n'en ont pas. */
async function resolveVisuals(meals) {
  const recipes = new Map()
  for (const m of meals) if (m.recipe?.id) recipes.set(m.recipe.id, m.recipe)
  const imageIds = new Set()
  const details = {}
  await Promise.all([...recipes.values()].map(async r => {
    if (await recipeHasImage(r)) {
      imageIds.add(r.id)
      return
    }
    if (!r.slug) return
    try {
      details[r.slug] = await fetchRecipe(r)
    } catch (err) {
      console.error('[BFF] recette', r.slug, err.message)
    }
  }))
  return { imageIds, details }
}

// --- App ---
const app = express()

app.get('/health', (_req, res) => {
  res.json({ ok: true, mealie: MEALIE_URL })
})

// GET /planning?days=3
app.get('/planning', async (req, res) => {
  try {
    const days = Math.max(1, Math.min(parseInt(req.query.days ?? '3', 10) || 3, 14))
    const today = new Date()
    const startStr = toDateStr(today)
    const endStr = toDateStr(addDays(today, days - 1))

    const data = await fetchMealie(
      `/api/households/mealplans?page=1&perPage=-1&start_date=${startStr}&end_date=${endStr}`
    )
    const items = data.items ?? []
    const { imageIds, details } = await resolveVisuals(items)

    // Group meals by date
    const byDate = {}
    for (const item of items) {
      if (!byDate[item.date]) byDate[item.date] = []
      byDate[item.date].push(item)
    }

    const result = []
    for (let i = 0; i < days; i++) {
      const d = addDays(today, i)
      const dateStr = toDateStr(d)
      const dayMeals = buildSlots(byDate[dateStr] ?? [], { mealieUrl: MEALIE_URL, details, imageIds })

      result.push({
        date: dateStr,
        display: formatDisplay(dateStr),
        label: formatLabel(dateStr, i),
        meals: dayMeals
      })
    }

    res.json({ days: result, refreshed_at: formatTime(new Date()) })
  } catch (err) {
    console.error('[/planning]', err.message)
    res.status(500).json({ error: err.message })
  }
})

// GET /next_meal
app.get('/next_meal', async (req, res) => {
  try {
    const now = new Date()
    const todayStr = toDateStr(now)
    const in2daysStr = toDateStr(addDays(now, 2))
    const currentHour = now.getHours()

    const data = await fetchMealie(
      `/api/households/mealplans?page=1&perPage=-1&start_date=${todayStr}&end_date=${in2daysStr}`
    )
    const items = data.items ?? []

    // Sort by date then by slot hour
    const sorted = items
      .map(m => ({ ...m, slotHour: SLOT_HOURS[m.entryType] ?? 12 }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.slotHour - b.slotHour)

    // 1. First upcoming meal today (slot hour >= currentHour)
    let next = sorted.find(m => m.date === todayStr && m.slotHour >= currentHour)

    // 2. If all today's meals have passed → show last planned meal of today (all-day display)
    if (!next) {
      const todayMeals = sorted.filter(m => m.date === todayStr)
      if (todayMeals.length > 0) next = todayMeals[todayMeals.length - 1]
    }

    // 3. No meals today at all → first meal of a future day
    if (!next) {
      next = sorted.find(m => m.date > todayStr)
    }

    if (!next) {
      return res.json({ empty: true, refreshed_at: formatTime(now) })
    }

    // mealplans ne contient pas recipeIngredient/recipeInstructions → fetch du détail
    const base = next.recipe ?? {}
    let recipe = base
    if (base.slug) {
      try {
        recipe = await fetchRecipe(base)
      } catch {
        // fallback sur les données partielles
      }
    }

    const calories = mealCalories(next)
    const hasImage = await recipeHasImage({ ...base, ...recipe, image: recipe.image ?? base.image })
    const emoji = hasImage ? '' : recipeEmoji(recipe)
    res.json({
      empty: false,
      refreshed_at: formatTime(now),
      type: next.entryType,
      label: SLOT_LABELS[next.entryType] ?? next.entryType,
      date: next.date,
      name: recipe.name ?? next.title ?? '',
      image_url: hasImage ? recipeImageUrl(recipe.id) : '',
      emoji,
      emoji_url: emojiImageUrl(emoji),
      calories,
      calories_label: calories === null ? '' : `${calories} kcal`,
      description: recipe.description ?? '',
      ingredients: (recipe.recipeIngredient ?? []).map(formatIngredient).filter(Boolean),
      instructions: (recipe.recipeInstructions ?? []).map(s => s.text).filter(Boolean)
    })
  } catch (err) {
    console.error('[/next_meal]', err.message)
    res.status(500).json({ error: err.message })
  }
})

app.listen(PORT, () => {
  console.log(`[BFF] Running on port ${PORT}`)
  console.log(`[BFF] Mealie: ${MEALIE_URL}`)
})
