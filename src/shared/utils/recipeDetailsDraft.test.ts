import { describe, expect, it } from "vitest"
import type { RecipeFormData } from "../types/mealie.ts"
import { draftToFormPatch, lacksRecipeDetails } from "./recipeDetailsDraft.ts"
import { parseImagineResponse, parseLooseMinutes } from "../../infrastructure/recipe/recipeDetailsPrompts.ts"

const emptyForm: RecipeFormData = {
  name: "Blanquette de veau",
  description: "",
  prepTime: "",
  performTime: "",
  totalTime: "",
  recipeYield: "",
  recipeIngredient: [{ quantity: "1", unit: "", food: "", note: "" }],
  recipeInstructions: [{ text: "" }],
  seasons: [],
  categories: [],
  tags: [],
}

const draft = {
  origin: "ai" as const,
  title: "Blanquette de veau",
  ingredients: [{ quantity: "800", unit: "g", food: "veau", note: "" }],
  instructions: ["Couper la viande.", "Mijoter 1 h 30."],
  servings: 4,
  prepMinutes: 20,
  cookMinutes: 90,
}

describe("draftToFormPatch", () => {
  it("remplit une recette vide (ingrédients, étapes, temps, portions)", () => {
    expect(lacksRecipeDetails(emptyForm)).toBe(true)
    const patch = draftToFormPatch(emptyForm, draft)
    expect(patch.recipeIngredient?.[0].food).toBe("veau")
    expect(patch.recipeIngredient?.at(-1)?.food).toBe("")
    expect(patch.recipeInstructions?.map((s) => s.text)).toEqual(draft.instructions)
    expect(patch).toMatchObject({ prepTime: "20", performTime: "90", recipeYield: "4" })
  })

  it("ne touche pas à ce qui est déjà saisi", () => {
    const form = {
      ...emptyForm,
      prepTime: "10",
      recipeIngredient: [{ quantity: "1", unit: "kg", food: "tendron", note: "" }],
    }
    const patch = draftToFormPatch(form, draft)
    expect(patch.recipeIngredient).toBeUndefined()
    expect(patch.prepTime).toBeUndefined()
    expect(patch.recipeInstructions).toHaveLength(2)
  })
})

describe("parseImagineResponse", () => {
  it("lit le JSON de l'IA, même entouré de texte, et ignore les ingrédients sans nom", () => {
    const raw = 'Voici : {"servings":"4","ingredients":[{"quantity":"2,5","unit":"cl","food":"vin blanc"},{"food":""},"2 gousses d\'ail"],"instructions":["Mélanger",""]}'
    const result = parseImagineResponse(raw, { name: "Moules" })
    expect(result.servings).toBe(4)
    expect(result.ingredients.map((i) => [i.quantity, i.unit, i.food])).toEqual([["2.5", "cl", "vin blanc"], ["2", "gousse", "ail"]])
    expect(result.instructions).toEqual(["Mélanger"])
  })

  it("refuse une réponse vide ou illisible", () => {
    expect(() => parseImagineResponse("désolé", { name: "x" })).toThrow()
    expect(() => parseImagineResponse('{"ingredients":[],"instructions":[]}', { name: "x" })).toThrow()
  })
})

describe("parseLooseMinutes", () => {
  it("lit les durées Marmiton et ISO", () => {
    expect(parseLooseMinutes("1h30")).toBe(90)
    expect(parseLooseMinutes("45 min")).toBe(45)
    expect(parseLooseMinutes("PT1H5M")).toBe(65)
    expect(parseLooseMinutes("")).toBeUndefined()
  })
})
