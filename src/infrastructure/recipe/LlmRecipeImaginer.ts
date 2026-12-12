import type { IRecipeImaginer, RecipeDetailsDraft, RecipeDetailsRequest } from "../../domain/recipe/services/IRecipeDetailsSource.ts"
import { llmChat } from "../llm/LLMService.ts"
import { IMAGINE_SYSTEM_PROMPT, buildImaginePrompt, parseImagineResponse } from "./recipeDetailsPrompts.ts"

type ChatFn = (systemPrompt: string, userMessage: string) => Promise<string>

/** Adaptateur IA : appel depuis le navigateur via llmChat (la clé API reste locale). */
export class LlmRecipeImaginer implements IRecipeImaginer {
  private readonly chat: ChatFn

  constructor(chat: ChatFn = llmChat) {
    this.chat = chat
  }

  async imagine(request: RecipeDetailsRequest): Promise<RecipeDetailsDraft> {
    return parseImagineResponse(await this.chat(IMAGINE_SYSTEM_PROMPT, buildImaginePrompt(request)), request)
  }
}
