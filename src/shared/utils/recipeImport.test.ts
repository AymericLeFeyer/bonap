import { describe, expect, it } from "vitest"
import { isCompleteImportedRecipe, mergeImportedRecipe } from "./recipeImport.ts"

// JSON-LD de papillesetpupilles.fr (issue #207) : nom + ingrédients, aucune étape.
const partial = {
  name: "Chou-fleur rôti au four",
  ingredients: ["1 chou-fleur", "2 c. à s. de câpres", "150 g de yaourt grec"],
  steps: [],
  tags: [],
  imageUrl: "https://example.com/chou-fleur.jpg",
  prepTime: "15 min",
  cookTime: "",
  totalTime: "55 min",
}

const fromLlm = {
  name: "Chou fleur roti",
  ingredients: ["chou-fleur"],
  steps: ["Préchauffer le four.", "Rôtir 40 min."],
  tags: ["légumes"],
  imageUrl: "",
  prepTime: "",
  cookTime: "40 min",
  totalTime: "",
  marmitonUrl: "https://example.com/recette",
}

describe("isCompleteImportedRecipe", () => {
  it("refuse une recette sans étapes", () => {
    expect(isCompleteImportedRecipe(partial)).toBe(false)
  })
  it("accepte nom + 2 ingrédients + 1 étape", () => {
    expect(isCompleteImportedRecipe({ ...partial, steps: ["Rôtir."] })).toBe(true)
  })
})

describe("mergeImportedRecipe", () => {
  it("complète les étapes en gardant les données de la page", () => {
    const merged = mergeImportedRecipe(partial, fromLlm)
    expect(merged.steps).toEqual(fromLlm.steps)
    expect(merged.name).toBe(partial.name)
    expect(merged.ingredients).toEqual(partial.ingredients)
    expect(merged.imageUrl).toBe(partial.imageUrl)
    expect(merged.cookTime).toBe("40 min")
    expect(merged.totalTime).toBe("55 min")
    expect(merged.marmitonUrl).toBe(fromLlm.marmitonUrl)
    expect(isCompleteImportedRecipe(merged)).toBe(true)
  })
  it("des noms sans quantité ne remplacent pas une liste chiffrée", () => {
    // JSON-LD réel de papillesetpupilles.fr : « Ail », « Câpres »… sans quantités.
    const bareNames = { ...partial, ingredients: ["Ail", "Câpres", "Chou-fleur"] }
    const found = { ...fromLlm, ingredients: ["1 chou-fleur", "2 c. à s. de câpres"] }
    expect(mergeImportedRecipe(bareNames, found).ingredients).toEqual(found.ingredients)
  })
  it("sans base partielle, renvoie la recette trouvée", () => {
    expect(mergeImportedRecipe(null, fromLlm)).toBe(fromLlm)
  })
})
