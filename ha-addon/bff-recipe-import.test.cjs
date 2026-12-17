'use strict'

// node --test ha-addon/bff-recipe-import.test.cjs
const { test, describe } = require('node:test')
const assert = require('node:assert/strict')
const { isCompleteRecipe, mergeRecipes, recipeTextForLlm } = require('./bff-recipe-import.cjs')

// JSON-LD de papillesetpupilles.fr (issue #207) : nom + ingrédients, aucune étape.
const noSteps = {
  name: 'Chou-fleur rôti au four',
  ingredients: ['1 chou-fleur', '2 c. à s. de câpres', '150 g de yaourt grec', '1 gousse d\'ail'],
  steps: [],
  tags: [],
  imageUrl: 'https://example.com/chou-fleur.jpg',
  prepTime: '15 min',
  cookTime: '40 min',
  totalTime: '55 min',
}

describe('isCompleteRecipe', () => {
  test('refuse une recette sans étapes', () => assert.equal(isCompleteRecipe(noSteps), false))
  test('refuse des étapes vides', () => assert.equal(isCompleteRecipe({ ...noSteps, steps: ['  '] }), false))
  test('refuse moins de deux ingrédients', () =>
    assert.equal(isCompleteRecipe({ ...noSteps, ingredients: ['sel'], steps: ['Cuire.'] }), false))
  test('refuse une recette sans nom', () =>
    assert.equal(isCompleteRecipe({ ...noSteps, name: '', steps: ['Cuire.'] }), false))
  test('accepte nom + 2 ingrédients + 1 étape', () =>
    assert.equal(isCompleteRecipe({ ...noSteps, steps: ['Rôtir le chou-fleur.'] }), true))
  test('accepte null sans planter', () => assert.equal(isCompleteRecipe(null), false))
})

describe('mergeRecipes', () => {
  const fromLlm = {
    name: 'Chou fleur roti',
    ingredients: ['chou-fleur', 'câpres'],
    steps: ['Préchauffer le four.', 'Rôtir 40 min.'],
    tags: ['légumes'],
    imageUrl: '',
    prepTime: '',
    cookTime: '',
    totalTime: '',
  }

  test('garde les étapes trouvées et les champs du JSON-LD', () => {
    const merged = mergeRecipes(noSteps, fromLlm)
    assert.deepEqual(merged.steps, fromLlm.steps)
    assert.equal(merged.name, noSteps.name)
    assert.deepEqual(merged.ingredients, noSteps.ingredients)
    assert.equal(merged.imageUrl, noSteps.imageUrl)
    assert.equal(merged.totalTime, '55 min')
    assert.deepEqual(merged.tags, ['légumes'])
    assert.equal(isCompleteRecipe(merged), true)
  })

  test('ne remplace pas des ingrédients par une liste trop courte', () => {
    const merged = mergeRecipes({ ...noSteps, ingredients: ['sel'] }, fromLlm)
    assert.deepEqual(merged.ingredients, fromLlm.ingredients)
  })

  test('des noms sans quantité ne remplacent pas une liste chiffrée', () => {
    // JSON-LD réel de papillesetpupilles.fr : « Ail », « Câpres »… sans quantités.
    const bareNames = { ...noSteps, ingredients: ['Ail', 'Câpres', 'Chou-fleur'] }
    const found = { ...fromLlm, ingredients: ['1 chou-fleur', '2 c. à s. de câpres', '1 gousse d\'ail'] }
    assert.deepEqual(mergeRecipes(bareNames, found).ingredients, found.ingredients)
  })

  test('des noms sans quantité priment sur une autre liste sans quantité', () => {
    const bareNames = { ...noSteps, ingredients: ['Ail', 'Câpres', 'Chou-fleur'] }
    assert.deepEqual(mergeRecipes(bareNames, fromLlm).ingredients, bareNames.ingredients)
  })

  test('sans base partielle, renvoie la recette trouvée', () => {
    assert.equal(mergeRecipes(null, fromLlm), fromLlm)
  })

  test('sans recette trouvée, renvoie la base partielle', () => {
    assert.equal(mergeRecipes(noSteps, null), noSteps)
  })
})

describe('recipeTextForLlm', () => {
  // Page type papillesetpupilles.fr : « Recettes » et « Ingrédients » dans le menu,
  // un long encart avant la vraie liste.
  const menu = 'Menu Accueil Recettes Ingrédients Découvertes Voyages ' + 'Encart autrice. '.repeat(200)
  const recipe = 'Ingrédients Pour le chou-fleur : 1 chou-fleur 3 cuillères à soupe d’huile 1 pincée de sel ' +
    '125 g de yaourt grec 1 gousse d’ail Préparation Enlevez les parties vertes du chou-fleur. Finition : servez.'

  test('part de la liste d’ingrédients chiffrée, pas du menu', () => {
    const text = recipeTextForLlm(menu + recipe)
    assert.ok(text.includes('125 g de yaourt grec'))
    assert.ok(text.includes('Enlevez les parties vertes'))
    assert.ok(text.includes('Finition'))
  })

  test('sans liste chiffrée, part du premier mot-clé de recette', () => {
    const text = recipeTextForLlm('x'.repeat(500) + ' Préparation : cuire le riz.')
    assert.ok(text.includes('cuire le riz'))
    assert.ok(text.length < 500)
  })

  test('limite la longueur du texte', () => {
    assert.ok(recipeTextForLlm(recipe + 'z'.repeat(20000)).length <= 6000)
  })
})
