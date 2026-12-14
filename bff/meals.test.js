'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { decodeMealText, mealCalories, emojiImageUrl, buildSlots } = require('./meals')

const recipe = (over = {}) => ({ id: 'r1', slug: 'poulet', name: 'Poulet', image: '27', tags: [{ slug: 'calorie-1000' }], ...over })

test('decodeMealText lit le type de plat et la portion', () => {
  assert.deepEqual(decodeMealText('[s:4][c:dessert][p:large][b:freezer:2026-11-02][g:Marc]note'), {
    course: 'dessert', portion: 'large', note: 'note',
  })
  assert.deepEqual(decodeMealText(''), { course: 'plat', portion: 'normal', note: '' })
  assert.equal(decodeMealText('[x:1]texte').note, '[x:1]texte')
})

test('mealCalories applique la taille de portion', () => {
  assert.equal(mealCalories({ recipe: recipe(), text: '' }), 1000)
  assert.equal(mealCalories({ recipe: recipe(), text: '[s:4][p:small]' }), 850)
  assert.equal(mealCalories({ recipe: recipe(), text: '[p:large]' }), 1150)
  assert.equal(mealCalories({ recipe: recipe({ tags: [] }), text: '' }), null)
})

test('mealCalories compte 1500 kcal au resto / chez des amis', () => {
  assert.equal(mealCalories({ recipe: recipe({ slug: 'resto', tags: [] }), text: '' }), 1500)
  assert.equal(mealCalories({ recipe: recipe({ slug: 'on-est-invites', tags: [] }), text: '[p:large]' }), 1725)
})

test('emojiImageUrl donne le fichier Twemoji', () => {
  assert.match(emojiImageUrl('🥚'), /\/1f95a\.svg$/)
  assert.match(emojiImageUrl('🍽️'), /\/1f37d\.svg$/)
  assert.equal(emojiImageUrl(''), '')
})

test('buildSlots garde déjeuner et dîner même vides', () => {
  const slots = buildSlots([{ entryType: 'dinner', text: '', recipe: recipe() }], { mealieUrl: 'http://m' })
  assert.deepEqual(slots.map(s => [s.type, s.empty]), [['lunch', true], ['dinner', false]])
  assert.equal(slots[1].calories_label, '1000 kcal')
  assert.equal(slots[1].image_url, 'http://m/api/media/recipes/r1/images/min-original.webp')
})

test('buildSlots : emoji pour un plat sans image, plat avant dessert', () => {
  const meals = [
    { entryType: 'lunch', text: '[c:dessert]', recipe: recipe({ id: 'd', slug: 'tarte', name: 'Tarte' }) },
    { entryType: 'lunch', text: '', recipe: recipe({ image: null, tags: [] }) },
  ]
  const [lunch] = buildSlots(meals, { mealieUrl: 'http://m', details: { poulet: { extras: { bonap_emoji: '🥚' } } } })
  assert.equal(lunch.name, 'Poulet')
  assert.equal(lunch.image_url, '')
  assert.equal(lunch.emoji, '🥚')
  assert.equal(lunch.calories, null)
  assert.deepEqual(lunch.others, ['Tarte'])
})

test('buildSlots : image trouvée dans Mealie même si le champ image est null', () => {
  const meals = [{ entryType: 'lunch', text: '', recipe: recipe({ image: null }) }]
  const [withFile] = buildSlots(meals, { mealieUrl: 'http://m', imageIds: new Set(['r1']) })
  assert.equal(withFile.image_url, 'http://m/api/media/recipes/r1/images/min-original.webp')
  const [noFile] = buildSlots(meals, { mealieUrl: 'http://m', imageIds: new Set(), details: { poulet: { extras: { bonap_emoji: '🥚' } } } })
  assert.equal(noFile.image_url, '')
  assert.equal(noFile.emoji, '🥚')
})
