# CLAUDE.md — Bonap

Mémoire projet pour Claude Code. Compressée depuis les 5 livrables `docs/` (MVP-SCOPE, PDL, SDLC, ROADMAP, MVP-EXEC). Mis à jour : 2026-10-22.

## 1. Projet

**Bonap** : front-end React pour [Mealie](https://mealie.io) (app self-hosted de recettes + planning repas). Remplace l'UI Mealie par une interface enrichie (suggestions IA, stats, liste de courses avec "Habituels", thème personnalisable).

**Env** (`.env`) : `VITE_MEALIE_URL` (URL instance Mealie), `VITE_MEALIE_TOKEN` (bearer API). Vite proxie `/api` → Mealie en dev. En prod, Mealie doit être accessible depuis le navigateur.

## 2. Stack

React 19 · TypeScript 5.9 strict · Vite 8 · Tailwind v4 (`@tailwindcss/vite`) · React Router v7 · shadcn/ui (Radix + Tailwind, composants dans `src/presentation/components/ui/`) · lucide-react · react-markdown · ESLint 9 + Prettier. **Pas de React Query/Zustand/Redux** — état via `useState`/`useCallback`/`useRef` dans hooks custom.

## 3. Architecture DDD

```
src/
├── domain/          # Métier pur. organizer/ (foods, units, categories, tags), planning/ (+ services/PlanningStatsService), recipe/, shopping/ (entities + repositories)
├── application/     # Use cases. Une classe par use case, injection de repo. <domaine>/usecases/<Verbe><Nom>UseCase.ts
├── infrastructure/  # container.ts (SINGLETON — toutes les instances repo + use case), llm/ (AssistantService streaming + tools, LLMService single-turn, LLMConfigService), mealie/api/ + mealie/repositories/, shopping/ (FoodLabelStore, RecipeSlugStore — localStorage), theme/ThemeService.ts
├── presentation/    # components/ (ui/ shadcn + Layout, Sidebar, AssistantDrawer, RecipeCard, RecipeDetailModal, RecipeFormDialog, RecipePickerDialog…), hooks/ (useRecipesInfinite, useRecipe, usePlanning, useShopping, useStats, useAssistant, useTheme…), pages/ (RecipesPage, PlanningPage, StatsPage, ShoppingPage, SuggestionsPage, SettingsPage…)
├── shared/types/    # mealie.ts, llm.ts, errors.ts (MealieApiError + 404/401/5xx spécialisés)
├── shared/utils/    # date.ts, duration.ts (ISO 8601 PT1H30M ↔ "1 h 30 min"), food.ts (extractFoodKey), season.ts (tags `saison-`)
└── lib/utils.ts     # cn() (clsx + tailwind-merge)
```

**Container pattern** : `src/infrastructure/container.ts` est le SEUL fichier qui instancie repos + use cases. Les hooks importent depuis ce fichier, jamais `new XxxRepository()` dans un hook/composant.

## 4. Domaines métier

### 4.1 Domaine `recipe`

**Entité principale** : `MealieRecipe` (dans `shared/types/mealie.ts`)
```typescript
{ id, slug, name, description?, image?, recipeCategory?, tags?, prepTime?, performTime?,
  recipeIngredient?, recipeInstructions?, extras? }
```

**Interface repository** (`IRecipeRepository`) :
- `getAll(page?, perPage?, filters?)` → `MealiePaginatedRecipes`
- `getBySlug(slug)` → `MealieRecipe`
- `create(name)` → `string` (retourne le slug)
- `update(slug, data: RecipeFormData)` → `MealieRecipe`
- `updateSeasons(slug, seasons)` → `MealieRecipe`
- `updateCategories(slug, categories)` → `MealieRecipe`
- `uploadImage(slug, file)` → `void`

**Use cases** :
- `GetRecipesUseCase.execute(page, perPage, filters)` — liste paginée avec filtres (search, categories, tags, maxTotalTime, seasons)
- `GetRecipeUseCase.execute(slug)` — détail
- `GetRecipesByIdsUseCase.execute(ids)` — plusieurs recettes par IDs (utile pour stats/shopping)
- `CreateRecipeUseCase.execute(data)` — crée + résout ingrédients + upload image
- `UpdateRecipeUseCase.execute(slug, data)` — même flux que create
- `UpdateSeasonsUseCase.execute(slug, seasons)` — met à jour les tags saison sans toucher les autres tags
- `UpdateCategoriesUseCase.execute(slug, categories)` — met à jour les catégories

**Particularité saisons** : les saisons sont stockées comme des **tags Mealie** avec le préfixe `saison-` (ex: `saison-ete`). Les filtres côté API Mealie ne supportent pas les saisons nativement, donc le filtrage saison se fait côté client via ces tags.

**Durées** : stockées en ISO 8601 (`PT30M`, `PT1H30M`) dans Mealie. Le formulaire accepte des minutes brutes (converti automatiquement). `formatDuration()` parse les deux formats.

**Portions (servings)** : Mealie expose **trois champs** sur la recette :
- `recipeServings: number` — nombre de portions (numérique, source de vérité écriture)
- `recipeYieldQuantity: number` — quantité de rendement (numérique, mirroir)
- `recipeYield: string` — libellé textuel ("portions", "personnes", "cookies"…)

À l'**écriture**, `RecipeRepository.update()` met le nombre saisi à la fois dans `recipeServings` ET `recipeYieldQuantity`, et garde `recipeYield` comme libellé texte (avec strip d'un préfixe numérique parasite éventuel).

À la **lecture**, utiliser `getRecipeServings(recipe)` (`shared/utils/servings.ts`) qui applique l'ordre de priorité : `recipeServings` > `recipeYieldQuantity` > `parseServings(recipeYield)`. **Ne pas appeler `parseServings(recipe.recipeYield)` directement** — c'est l'origine du bug de l'issue #14 (les valeurs Bonap-écrites n'étaient jamais relues).

Format planning : les portions par repas sont encodées en préfixe dans la note du mealplan via `[s:N]note utilisateur` (helpers `encodeServingsInText` / `decodeServingsFromText`). Le helper `getMealServings(meal)` retourne le nombre encodé sinon retombe sur la base de la recette.

### 4.2 Domaine `planning`

**Entité principale** : `MealieMealPlan`
```typescript
{ id: number, date: string, entryType: string, title?, recipeId?, recipe? }
```

**Interface repository** (`IPlanningRepository`) :
- `getWeekPlanning(startDate, endDate)` → `MealieMealPlan[]`
- `addMeal({ date, entryType, recipeId })` → `MealieMealPlan`
- `deleteMeal(id)` → `void`

**Use cases** :
- `GetWeekPlanningUseCase.execute(start, end)` — planning sur une plage
- `GetPlanningRangeUseCase.execute(start, end)` — idem (utilisé dans Stats + Suggestions)
- `AddMealUseCase.execute(date, entryType, recipeId)` — ajoute un repas
- `DeleteMealUseCase.execute(id)` — supprime
- `GetStatsUseCase` (fichier seul, contient `getPeriodDates`) — calcule les dates selon la période choisie (30d, 90d, 12m)

**Services domaine** (`PlanningStatsService`) :
- `computeLeftoverPercentage(mealPlans)` — % de repas "restes" (même recette sur 2 créneaux consécutifs)
- `computeStreak(mealPlans, start, end)` — semaines complètes consécutives
- `computeCategoryStats(recipes)` — distribution par catégorie

**Logique planning** : la page Planning affiche une fenêtre glissante de 3/5/7 jours avec prefetch ±14 jours en cache mémoire. `entryType` est "lunch" ou "dinner".

### 4.3 Domaine `shopping`

**Entités** (`domain/shopping/entities/ShoppingItem.ts`) :
```typescript
ShoppingItem { id, shoppingListId, checked, position, isFood, note?, quantity?, unitName?, foodName?, label?, display?, recipeNames?, source: "mealie" }
ShoppingList { id, name, labels: ShoppingLabel[] }
ShoppingLabel { id, name, color? }
```

**Interface repository** (`IShoppingRepository`) :
- `getOrCreateDefaultList()` → `ShoppingList` (liste "Bonap", auto-créée si absente)
- `getOrCreateHabituelsList()` → `ShoppingList` (liste "Habituels", auto-créée si absente)
- `getItems(listId)` → `{ items, labels }`
- `addItem(listId, data)` — ajout unitaire
- `addItems(listId, items)` — ajout en masse (bulk)
- `updateItem(listId, item)` → `ShoppingItem`
- `deleteItem(listId, itemId)` — suppression d'un item
- `deleteCheckedItems(listId, items)` — vide les cochés
- `deleteAllItems(listId, items)` — vide tout

**Use cases** :
- `GetShoppingItemsUseCase.execute()` — charge les deux listes (Bonap + Habituels) en parallèle
- `AddItemUseCase.execute(listId, note, quantity, labelId?)` — ajoute un item
- `AddRecipesToListUseCase.execute(listId, entries)` — ajoute les ingrédients de plusieurs recettes ; chaque entry accepte un `servingsRatio` qui multiplie les quantités (scaling)
- `ToggleItemUseCase.execute(listId, item)` — coche/décoche
- `DeleteItemUseCase.execute(listId, itemId)` — supprime
- `ClearListUseCase.execute(listId, items, mode)` — mode: "checked" | "all"

**FoodLabelStore** : persistance localStorage (`bonap:food_labels`) — mémorise food_key → labelId pour pré-assigner automatiquement les labels lors des prochains ajouts.

**extractFoodKey** : normalise un nom d'aliment (minuscules, strip unités) pour déduplication et matching.

### 4.4 Domaine `organizer`

Référentiels Mealie (aliments, unités, catégories, tags) :
- `GetFoodsUseCase.execute()` → `MealieFood[]`
- `CreateFoodUseCase.execute(name)` → `MealieFood` (crée si absent)
- `GetUnitsUseCase.execute()` → `MealieUnit[]`
- `GetCategoriesUseCase.execute()` → `MealieCategory[]`
- `GetTagsUseCase.execute()` → `MealieTag[]`

**resolveIngredients** (`application/recipe/usecases/resolveIngredients.ts`) : fonction clé qui, lors de la sauvegarde d'une recette, résout chaque ingrédient du formulaire (nom → id Mealie), en créant l'aliment s'il n'existe pas. Les unités ne sont PAS créées automatiquement (lookup uniquement).

---

## 5. Infrastructure / API Mealie

### 5.1 Client HTTP

`MealieApiClient` — singleton `mealieApiClient` (exporté depuis `src/infrastructure/mealie/api/index.ts`).

## 5. API Mealie (`MealieApiClient`, singleton `mealieApiClient`)

Auth `Authorization: Bearer <VITE_MEALIE_TOKEN>`. Erreurs 401/404/5xx mappées. Endpoints :

| Méthode | Endpoint | Usage |
|---------|----------|-------|
| GET | `/api/recipes?page=&perPage=&search=&categories=&tags=&maxTotalTime=` | Liste recettes paginée |
| GET | `/api/recipes/:slug` | Détail recette |
| POST | `/api/recipes` `{ name }` | Création recette (retourne slug ou `{ slug }`) |
| PATCH | `/api/recipes/:slug` | Mise à jour recette (name, description, prepTime, performTime, recipeCategory, recipeIngredient, recipeInstructions, tags) |
| PUT | `/api/recipes/:slug/image` (multipart) | Upload image recette |
| GET | `/api/households/mealplans?page=1&perPage=-1&start_date=&end_date=` | Planning sur une plage |
| POST | `/api/households/mealplans` `{ date, entryType, recipeId }` | Ajout repas |
| DELETE | `/api/households/mealplans/:id` | Suppression repas |
| GET | `/api/households/shopping/lists?page=1&perPage=-1` | Liste des listes de courses |
| POST | `/api/households/shopping/lists` `{ name }` | Création liste |
| GET | `/api/households/shopping/lists/:id` | Items + labels d'une liste |
| POST | `/api/households/shopping/items/create-bulk` `[{ shoppingListId, note, isFood, quantity, ... }]` | Ajout items en masse |
| PUT | `/api/households/shopping/items` `[{ id, shoppingListId, checked, ... }]` | Mise à jour item(s) |
| DELETE | `/api/households/shopping/items?ids=&ids=...&` | Suppression items (multi-IDs via query string, noter le `&` final) |
| GET | `/api/organizers/categories` | Liste catégories |
| GET | `/api/organizers/tags` | Liste tags |
| GET | `/api/foods?page=1&perPage=-1&orderBy=name&orderDirection=asc` | Liste aliments |
| POST | `/api/foods` `{ id: "", name, description: "" }` | Création aliment |
| GET | `/api/units` | Liste unités |
| GET | `/api/media/recipes/:id/images/min-original.webp` | Image recette (proxié via `/api`) |

### 5.3 Particularités API Mealie

- **Pagination** : l'API retourne `per_page` / `total_pages` (snake_case) ; le repo normalise en camelCase.
- **`perPage=-1`** : récupère tout en une requête (utilisé pour les référentiels).
- **Tags saison** : préfixe `saison-` (ex: `saison-hiver`). `resolveSeasonTags()` résout les IDs existants avant PATCH.
- **Création recette** : POST `/api/recipes` retourne parfois un string (slug) parfois `{ slug }` — le repo gère les deux cas.
- **DELETE shopping items** : endpoint `?ids=xxx&ids=yyy&` avec un `&` final obligatoire (quirk Mealie).
- **updateItem shopping** : PUT retourne `MealieShoppingItem[] | null` — fallback si null.
- **Proxy LLM en dev** : Vite proxie aussi `/anthropic`, `/openai`, `/google-ai` vers les APIs respectives (contournement CORS).

---

## 6. Pages et routes

| Route | Page | Description |
|-------|------|-------------|
| `/` | → redirect vers la page d'accueil choisie (`HomeRedirect`, défaut `/recipes`) | |
| `/recipes` | `RecipesPage` | Grille de recettes avec filtres (search, catégories, tags, durée, saisons), scroll infini |
| `/recipes/new` | `RecipeFormPage` | Formulaire création recette |
| `/recipes/:slug/edit` | `RecipeFormPage` | Formulaire édition recette |
| `/recipes/:slug` | `RecipeDetailPage` | Détail recette (ingrédients, instructions, saisons, catégories) |
| `/planning` | `PlanningPage` | Calendrier planning (3/5/7 jours, navigation, ajout/suppression repas) |
| `/stats` | `StatsPage` | Statistiques (30j/90j/12m) : top recettes, top ingrédients, streak, restes, couverture catalogue |
| `/shopping` | `ShoppingPage` | Liste de courses "Bonap" + liste "Habituels" |
| `/suggestions` | `SuggestionsPage` | Suggestions IA (critères prédéfinis + texte libre → 5 suggestions via LLM) |
| `/settings` | `SettingsPage` | Config LLM (Anthropic/OpenAI/Google/Ollama), thème, couleur d'accent |
| `/kiosk` | `KioskPage` (`orientation="horizontal"`) | Affichage tablette plein écran — un jour par colonne, scroll horizontal |
| `/kiosk-vertical` | `KioskPage` (`orientation="vertical"`) | Même page en portrait — un jour par ligne, repas en colonnes, tout tient à l'écran |

**Mode kiosk** : hors `Layout` (pas de sidebar), auto-refresh toutes les 5 min, horloge mise à jour chaque minute. Le nombre de jours affichés (`kioskDays`, 3/5/7) vient de `usePlanningPreferences` (localStorage `bonap_kiosk_prefs`, réglable dans Settings). Un bouton dans le header bascule entre les deux orientations (`navigate(..., { replace: true })` pour que le retour arrière ramène au planning). Le root est en `h-screen` (pas `min-h-screen`) : c'est ce qui permet aux `h-full` / `flex-1` internes de se résoudre et évite le scroll de page en vertical.
| `/settings` | `SettingsPage` | Config LLM (Anthropic/OpenAI/Google/Mistral/Perplexity/OpenRouter/OpenCode Zen/OpenCode Go/Ollama), thème, couleur d'accent |

**Layout** : `Layout.tsx` wrap toutes les routes. Il contient `Sidebar` + `AssistantDrawer` (bouton flottant Sparkles en bas à droite).

---

## 7. Composants importants

### Composants partagés

- **`RecipeFormDialog`** : formulaire complet (nom, description, prepTime/performTime en minutes, ingrédients avec autocomplete food+unit, instructions, saisons, catégories/tags). Utilisé dans RecipeFormPage.
- **`RecipePickerDialog`** : recherche + sélection de recette. Utilisé dans PlanningPage pour choisir une recette à ajouter au planning.
- **`AssistantDrawer`** : drawer flottant avec chat IA. Outils disponibles : `search_recipe`, `add_to_planning`, `create_recipe`. Streaming Anthropic uniquement (les autres providers ont un fallback non-streaming sans tools).
- **`Autocomplete`** (`ui/autocomplete.tsx`) : input avec suggestions dropdown, rendu via portail pour éviter les problèmes de z-index dans les modals.

### Hooks custom (tous dans `src/presentation/hooks/`)

| Hook | Usage |
|------|-------|
| `useRecipesInfinite(filters)` | Scroll infini (50/page), reset auto sur changement de filtres |
| `useRecipe(slug)` | Chargement + mutations d'une recette |
| `useRecipeForm(recipe?)` | Logique du formulaire recette |
| `usePlanning()` | Planning avec cache ±14j, prefetch, add/delete |
| `useShopping()` | Liste complète Bonap + Habituels, toutes les mutations |
| `useStats()` | Stats avec sélecteur de période |
| `useCategories()` | Liste catégories (1 appel) |
| `useTags()` | Liste tags |
| `useFoods()` | Liste aliments |
| `useUnits()` | Liste unités |
| `useUpdateSeasons(slug)` | Mutation saisons recette |
| `useUpdateCategories(slug)` | Mutation catégories recette |
| `useAddRecipesToCart()` | Ajoute ingrédients d'une recette à la liste d'achat |
| `useCategorizeItems(items, labels)` | Regroupe les items par label pour affichage |
| `useAssistant()` | Chat assistant avec historique, tools, streaming |
| `useTheme()` | Thème + couleur d'accent avec ThemeService |
| `useSidebar()` | État ouvert/fermé sidebar (mobile) |
| `useHomePage()` | Page d'accueil (route `/`) : `homePage` choisi, `resolved` réellement atteignable, `available` = destinations proposables |

---

## 8. Patterns et conventions

### Créer un nouveau use case

1. Créer `src/application/<domaine>/usecases/MonUseCase.ts`
2. Pattern classe avec injection de dépendances :
```typescript
export class MonUseCase {
  constructor(private repo: IMonRepository) {}
  async execute(param: string): Promise<ResultType> {
    return this.repo.doSomething(param)
  }
}
```
3. Ajouter l'instance singleton dans `src/infrastructure/container.ts`
4. Créer le hook correspondant dans `src/presentation/hooks/useMonFeature.ts`
5. Le hook importe depuis `container.ts`, jamais depuis le repo directement

### Créer un nouveau composant

- Fichier dans `src/presentation/components/` ou `pages/`
- Toujours TypeScript strict, pas de `any`
- Classes Tailwind directement (pas de fichiers CSS séparés)
- Classes Radix via shadcn/ui pour dialog, badge, button, input, label
- `cn()` de `src/lib/utils.ts` pour les classes conditionnelles

### Convention de nommage

- Fichiers : PascalCase pour composants/classes, camelCase pour utils/hooks
- Use cases : `<Verbe><Nom>UseCase.ts`
- Repositories : `I<Nom>Repository.ts` (interface), `<Nom>Repository.ts` (implémentation)
- Hooks : `use<Nom>.ts` (camelCase, toujours avec `use` prefix)
- Exports : named exports partout, pas de default sauf `App.tsx` et `main.tsx`

### Gestion d'état

- Pas de store global (pas de Redux/Zustand)
- **useState + useCallback** dans les hooks custom pour l'état local + mutations
- **Optimistic updates** : pattern utilisé dans `useShopping` (ex: `toggleItem` — flip immédiat, rollback si erreur)
- Pas de React Query — les hooks gèrent manuellement le chargement/erreur/data

### Container pattern

`src/infrastructure/container.ts` est le seul fichier qui instancie les repos et use cases. Les hooks importent les instances depuis ce fichier. Jamais `new RecipeRepository()` dans un composant ou hook.

## 6. LLM / Assistant

Deux modes : `llmChat` (single-turn, SuggestionsPage) et `sendAssistantMessage` (streaming multi-turn + tools, AssistantDrawer). Providers : **Anthropic** (seul avec streaming + tool use), OpenAI/Google/Mistral/Perplexity/OpenRouter/OpenCode Zen/OpenCode Go (fallback single-turn sans tools), Ollama (local). Config dans localStorage `bonap_llm_config`. Tools : `search_recipe`, `add_to_planning`, `create_recipe` (synchro entre `AssistantService.ts` et `useAssistant.ts`). Proxy Vite dev : `/anthropic`, `/openai`, `/google-ai`, `/api/opencode`, `/api/opencode-go`.

## 7. Pages / routes

`/` → `/recipes` · `/recipes` · `/recipes/new` · `/recipes/:slug` · `/recipes/:slug/edit` · `/planning` (fenêtre 3/5/7j, cache ±14j) · `/stats` (30j/90j/12m) · `/shopping` (Bonap + Habituels) · `/suggestions` (IA) · `/settings` (LLM + thème). `Layout.tsx` wrap tout : Sidebar + AssistantDrawer (bouton flottant Sparkles).

## 8. Patterns / conventions

- **Nouveau use case** : classe + injection repo → instance dans `container.ts` → hook `use<Nom>.ts` qui importe depuis container → page. Jamais de `new XxxRepository()` hors container.
- **Nouveau composant** : TypeScript strict (pas de `any`), classes Tailwind directes, shadcn/ui pour dialog/badge/button/input/label, `cn()` pour classes conditionnelles.
- **Nommage** : PascalCase composants/classes, camelCase utils/hooks. Use cases `<Verbe><Nom>UseCase.ts`. Hooks `use<Nom>.ts` (préfixe `use` obligatoire). Named exports partout (sauf `App.tsx`/`main.tsx`).
- **État** : `useState`/`useCallback` + optimistic updates (pattern `useShopping.toggleItem` — flip immédiat, rollback si erreur). Pas de store global.
- **Scroll infini** : `useRecipesInfinite` avec `loadingRef` (anti double-fetch) + `filtersKey` sérialisé (arrays triés) pour reset stable.

## 8bis. Navigation

`shared/constants/navigation.ts` (`NAV_ROUTES` + `visibleNavRoutes`) est la source unique des destinations principales — sans icône, pour rester lisible depuis l'infrastructure. `presentation/components/navItems.ts` y associe les icônes lucide (`visibleNavItems`). Sidebar et sélecteur de page d'accueil consomment ce module : ajouter une entrée de navigation se fait à un seul endroit.

**Page d'accueil** (issue #158) : la route `/` redirige vers la préférence enregistrée (`HomePageService`, localStorage `bonap_home_page`, synchronisée serveur via `SERVER_SETTINGS_KEYS`). Réglable dans Paramètres → Apparence. Une valeur hors `NAV_ROUTES` ou pointant vers Suggestions IA sans fournisseur configuré retombe sur `/recipes`.

## 9. Thème

light/dark/system (localStorage `bonap_theme`) + 8 couleurs d'accent oklch (localStorage `bonap_accent`, CSS var `--color-primary`). Singleton `themeService` appliqué dans `main.tsx`.

## 10. Commandes

```bash
npm run dev      # Vite dev server (5173), proxy Mealie + LLM actif
npm run build    # tsc -b && vite build → dist/
npm run lint     # ESLint
npm run preview  # Prévisualisation prod
```

## 11. Pièges critiques

- **DELETE shopping items** : query string doit finir par `&` (`?ids=abc&ids=def&`) — sinon Mealie ignore.
- **POST `/api/recipes`** : retourne `"slug"` (string) OU `{ slug }` selon version — le repo gère les deux.
- **Saisons** : Mealie ne connaît pas les saisons nativement. Tags préfixe `saison-` (ex: `saison-ete`). Résoudre les IDs via GET `/api/organizers/tags` avant PATCH.
- **`perPage=-1`** : OK pour référentiels (foods, units, categories, tags). **Pas pour recettes** (potentiellement des milliers).
- **updateItem shopping** : PUT peut retourner `null` (certaines versions Mealie) — fallback sur données envoyées.
- **PUT shopping items = remplacement complet, pas un patch** : un payload sans `foodId` / `unitId` **détache l'aliment et l'unité** de l'article côté Mealie. Au rechargement, `food` et `unit` sont `null` : les articles issus de recettes (`isFood: true`, `note` vide) perdent leur nom et s'affichent « Article sans nom ». Toujours construire le payload via `toItemUpdate(item, listId, patch)` (`shared/utils/shoppingItemUpdate.ts`), jamais à la main. C'était la cause de la perte d'articles après le tri IA de la liste de courses (`useCategorizeItems` met à jour tous les articles non catégorisés d'un coup).
- **Durées** : formulaire en minutes integer, API en ISO 8601 (`PT30M`). Conversion dans `RecipeRepository.minutesToIso()`. `formatDuration()` accepte les deux formats.
- **PUT `/api/recipes/:slug` = remplacement complet** : `update()` repart de `current` et fusionne. Pour `recipeInstructions`, la fusion se fait par `id` — n'envoyer que `{ id, text }` effacerait `title` et surtout `ingredientReferences` (ingrédients associés à l'étape). Même famille de piège que le PUT shopping.
- **resolveIngredients** : 2 appels API (foods + units) à chaque create/update. Aliments créés auto, unités non créées (unitId reste undefined → texte libre).
- **Anthropic-only streaming + tool use** : les 8 autres providers ont fallback single-turn sans tools — documenté dans Settings.
- **OpenCode Go/Zen** : pas de CORS header → proxy Vite/nginx (`/api/opencode-go`, `/api/opencode`), comme Ollama.

### Sécurité (revue du 2026-09-11 — voir `SECURITY.md`)
- **Bonap n'a pas d'auth** : tout visiteur agit sur Mealie avec les droits du token. Tout ce qui est dans `/env-config.js` (`window.__ENV__`) est public.
- **Token Mealie côté serveur (Docker + addon HA)** : n'est plus écrit dans `env-config.js`. nginx l'injecte sur `/api/` via `map "$http_x_bonap_client:$http_authorization" $bonap_mealie_auth` — uniquement si le client envoie `X-Bonap-Client: 1` sans `Authorization` (en-tête custom = preflight CORS → anti-CSRF). `MealieApiClient.authHeaders()` envoie cet en-tête en runtime Docker. **Tout nouvel appel Mealie doit passer par `MealieApiClient`** (un `fetch` direct vers `/api/...` n'aura pas le token). Échappatoire : `BONAP_EXPOSE_MEALIE_TOKEN=true`.
- **Sorties réseau du BFF** : toute URL venant du navigateur (ou d'une page distante) passe par `safeRequest()` (`ha-addon/bff-net-guard.cjs`) — jamais `fetch()` direct. Politique `public` (import recette, proxy image) ou `local` (Ollama choisi dans Settings). L'IP est validée dans le hook `lookup` du socket (anti DNS rebinding / TOCTOU) et à chaque redirection. Tester une string de hostname ne protège de rien. Nouveau fichier BFF → l'ajouter au `COPY` des deux Dockerfiles.
- **Proxy image** (`/marmiton/image`) : seulement `image/jpeg|png|webp|gif|avif`, avec `CSP sandbox` + `nosniff`. Relayer du SVG/HTML depuis l'origine Bonap = XSS.
- **`/ollama-proxy`** : `OLLAMA_URL` (env) prime sur `X-Ollama-Target` ; endpoints Ollama en liste blanche (`OLLAMA_ROUTES`), réponses JSON uniquement, erreurs génériques. `BONAP_DYNAMIC_OLLAMA_PROXY=false` coupe la cible dynamique (idem `ollamaUrl` de `/marmiton/fetch-recipe`).
- **`/settings` (BFF)** : clés en liste blanche (`ha-addon/bff-settings.cjs`, miroir de `SERVER_SETTINGS_KEYS` — **ajouter une clé des deux côtés**), chaînes ≤ 16 Ko, `apiKey` retirée de `bonap_llm_config` (le serveur purge aussi les anciens fichiers). Côté front, `toServerSettingValue` / `mergeServerSettingValue` gardent la clé API dans le localStorage.
- **Gemini** : clé en en-tête `x-goog-api-key`, jamais `?key=` dans l'URL.
- **Tests BFF** : `npm run test:bff` (`node --test`, inclus dans `npm test`).

### Shopping
- L'ajout d'un item existant (même `foodKey`) **incrémente la quantité** plutôt que de dupliquer
- La liste "Bonap" et "Habituels" sont auto-créées dans Mealie si elles n'existent pas
- **Tri IA** (`useCategorizeItems`) : applique d'abord les labels connus du `FoodLabelStore`, puis un seul appel `llmChat` pour le reste. Chaque affectation passe par `updateItemLabel` → `toItemUpdate` (voir piège PUT ci-dessus).
- **Habituels** : créés avec `isFood: true` et un `foodId` résolu (création à la volée si l'aliment n'existe pas dans Mealie). Évite l'enregistrement en simple texte (note) qui empêchait le typage.

### Nutrition CIQUAL (docs/superpowers/specs/2026-10-05-calcul-nutrition-ciqual.md)
- **Dictionnaire d'aliments** côté BFF (`/data/bonap-nutrition-foods.json`, modules `ha-addon/bff-nutrition-*.cjs`) : une fiche par nom normalisé (`normalizeFoodKey`), partagée par toutes les recettes. Une fiche `validated` n'est jamais modifiée par l'automatique ou l'IA (`mergeFoodEntry`). Le nom CIQUAL est toujours relu côté serveur, jamais repris du client.
- **IA dans le navigateur** (`llmChat`, clé API locale) : elle choisit un code parmi les candidats, jamais de nutriments. Garde-fous dans `ClassifyIngredientsUseCase` (code hors liste ou confiance basse → « à vérifier »).
- **Nutrition par portion** : `extras.nutritionPerServing = "true"` + `extras.nutritionCoverage`. Sans le marqueur, la nutrition est un total de recette (anciennes données) : `balancedMealPlanner` divise alors par les portions. Couverture < 70 % → ignorée par l'auto-planification. **La liste `GET /api/recipes` ne renvoie ni `nutrition` ni `extras`** : Auto-planifier charge le détail de chaque recette (`GetAllRecipeDetailsUseCase`). Le tag `calorie-N` (écrit par `RecipeDrawer`, utilisé par le filtre calories) vaut les kcal **par portion**. `updateNutrition` ne doit jamais retomber sur un PATCH sans extras.
- **Affichage fiche recette** : `nutritionForServings(recipe, portions)` (`shared/utils/nutritionDisplay.ts`) multiplie la nutrition par portion par la valeur du sélecteur « Portions » (anciens totaux ramenés d'abord à une portion).
- **Micronutriments** (issue #201) : fer, calcium, zinc, iode, vitamines D et B12, ALA, par portion dans `extras` (clés `NUTRITION_EXTRAS.ironMg`… car le modèle `nutrition` de Mealie ignore les champs inconnus). Côté BFF, `parseMicronutrientContent` : « < 20 » = 0 (sous le seuil), « - » = absent, jamais 0. Une valeur couverte à moins de 70 % du poids de la recette n'est pas écrite et s'affiche « non renseigné » ; un recalcul retire les anciennes valeurs (`micronutrientsToStore`). Affichage seul sur la fiche, l'auto-planification ne les lit pas.
- Feature flag `ciqualAi` (`useCiqualAi` = flag + `llmConfigService.isConfigured()`). Lancement global : `/nutrition/ciqual`.
- **Table CIQUAL 2025** : archive `.7z` (XML UTF-8, l'ancienne 2020 était un `.zip` windows-1252, retirée par l'ANSES → 404). Extraction par `bsdtar` (`libarchive-tools` dans les deux Dockerfiles). L'adresse contient un identifiant aléatoire qui change à chaque version : surchargeable par `CIQUAL_ARCHIVE_URL`, page source `https://ciqual.anses.fr/#/cms/telechargement/node/20`. Un dossier de cache par archive. Au chargement, `foodStore.migrateCodes` remplace les codes 2020 supprimés (`CIQUAL_CODE_REPLACEMENTS`, tiré du fichier ANSES des évolutions) ou repasse la fiche « à revoir ».

### Mode cuisine
- **Ingrédients par étape** (issue #38) : Mealie relie une étape à ses ingrédients via `instruction.ingredientReferences[].referenceId` ↔ `ingredient.referenceId`. `ingredientsForInstruction()` (`shared/utils/instructionIngredients.ts`) fait la jointure ; `CookingMode` affiche l'encart « Pour cette étape » avec les quantités mises à l'échelle des portions. L'encart disparaît si la recette n'associe rien.
- **L'association se crée dans Mealie**, pas dans Bonap — le formulaire Bonap ne l'édite pas, mais ne l'écrase plus (voir piège PUT recette).

### Entrée / plat / dessert
- **Recette** : tags `type-entree` / `type-plat` / `type-dessert` (comme les saisons), plusieurs possibles. Lecture via `getRecipeCourses()` (`shared/utils/course.ts`) : tags `type-` > catégories/tags évocateurs (« Desserts », « Entrées »…) > plat par défaut. Écriture via `updateCourses()` ou `RecipeFormData.courses` (absent = tags `type-` conservés) ; `courseTagNamesToWrite()` n'écrit aucun tag quand les catégories donnent déjà le bon type.
- **Repas du planning** : `entryType` reste lunch/dinner, le type est un marqueur dans la note : `[s:4][c:dessert]note` (`shared/utils/mealText.ts`, absent = plat). Toujours réécrire la note via `buildMealText(meal, patch)` (`planningUtils.ts`), jamais `encodeServingsInText` à la main — sinon le type est perdu. Ordre écrit : `[s:N][c:…][p:…][b:…][g:…]note`.
- **Auto-planifier** et Suggestions IA ne tirent que des recettes `plat`. Un créneau « vide » = sans plat.

### Taille de portion mangée (planning)
- Marqueur `[p:small]` / `[p:large]` dans la note du repas (absent = normale, jamais écrit), via `buildMealText(meal, { portion })`. Petite = −15 % de kcal, grande = +15 % (`PORTION_FACTORS`, `shared/utils/mealCalories.ts`).
- Kcal d'un repas planifié = tag `calorie-N` de la recette (par portion, déjà ajusté) × facteur : toujours `getMealCalories(meal)` / `sumMealCalories(meals)`, jamais le tag brut. Affiché par repas (`PortionSizeControl` : P / N / G + kcal) et en total par jour (kcal par personne, « + » si des repas n'ont pas de calories) sur mobile, tablette et desktop. Masqué si le flag `nutrition` est coupé.
- Ni les stats ni l'auto-planification ne lisent les kcal des repas déjà planifiés (l'auto-planification crée des portions normales) : rien d'autre à ajuster aujourd'hui. Le kiosk n'affiche pas les kcal.

### Mobile (< 768px, breakpoint `md`)
- « Mobile » = `MOBILE_MEDIA_QUERY` / `isMobileViewport()` (`shared/utils/viewport.ts`), le même seuil que la bascule cartes ↔ tableau du planning. Tablette (≥ 768) et kiosk : inchangés.
- **Accueil** : `/` ouvre toujours `/planning` sur mobile (`useHomePage().landing`, `MOBILE_HOME_PAGE`), sans toucher à la préférence `bonap_home_page` qui vaut pour desktop/tablette.
- **Navigation** (`MobileNav.tsx`) : barre du bas = routes `mobileBar: true` de `NAV_ROUTES` (Planning, Courses, Recettes, Stats) + bouton « Menu » (burger) qui liste toutes les destinations, Paramètres et Mealie.
- **Planning en lecture seule par défaut** : pas d'ajout, de suppression, de menu ni de drag & drop ; un tap ouvre la recette ; seule la taille de portion se modifie. Bouton « Modifier / Terminer » en haut à droite (`mobileEdit`, non persisté) : réactive tout, plus panier, kiosk et auto-planification.

### Batch cooking (`/batch`)
- **Recette batch** = tag `batch` + extras `batchFridgeDays`, `batchFreezerDays`, `batchStock` (JSON `[{ location: "fridge"|"freezer", count, preparedAt: "YYYY-MM-DD" }]`, une entrée par endroit + date). Tout est dans Mealie : stock partagé entre appareils, sans BFF. Helpers purs dans `shared/utils/batch.ts`.
- **Écriture uniquement via `updateBatch(slug, current => next)`** (`RecipeRepository`, relit la recette avant d'écrire). `update()` (formulaire) ignore les clés batch du formulaire et recopie tag + extras batch de `current` : un formulaire resté ouvert n'écrase jamais le stock. Mealie remplace l'objet extras en entier : partir de `withoutBatchExtras(current.extras)`.
- **Planning** : onglet « Batch » du `RecipePickerDialog`. Le repas porte `[b:freezer:2026-11-02]` dans sa note (`mealText.ts`, toujours via `buildMealText`) et le plat sort du stock (`takeFromStock`). Supprimer un repas batch daté d'aujourd'hui ou plus tard le remet en stock ; un repas passé est considéré mangé. Un déplacement (drag & drop) garde le marqueur sans toucher au stock.
- **Rappel décongélation** : `MealBatchBadge` (planning, mobile, kiosk) affiche « À sortir du congélateur aujourd'hui » la veille d'un repas venu du congélateur.
- **IA** : `SuggestBatchRecipesUseCase` + `LlmBatchAdvisor` (`llmChat`, par paquets de 80 plats non batch) proposent recettes + durées ; rien n'est écrit avant validation dans `BatchAiDialog`. Des durées déjà saisies priment sur l'estimation.

### Portions / scaling
- **Lecture** : toujours `getRecipeServings(recipe)`, jamais `parseServings(recipe.recipeYield)` — voir `shared/utils/servings.ts`. Le bug #14 venait précisément de cette confusion.
- **Scaling à l'ajout au panier** : `AddRecipesToListUseCase` multiplie `quantity` par `servingsRatio` quand l'ingrédient a `quantity > 0` ET au moins l'un de `unit` ou `food` (sinon impossible à formater proprement). Output : `"500 g farine"`, `"2 oignon"`, ou fallback texte brut. Évite les artefacts type `3 1 cup farine` car ce cas (quantité dans la note libre, pas dans `quantity`) tombe en fallback.
- **`InlineEditServings`** (dans `RecipeEditorShared.tsx`) : composant +/- avec affichage du facteur d'échelle (`2×`, `1.5×`) — utilisé sur la fiche recette en édition.
- **MealCell** : sélecteur +/- par repas dans le planning. Le delta est encodé via `[s:N]` dans la note du mealplan, ce qui évite de modifier la recette de base.

- **v1.0** : en prod (v1.3.5 courant). Maintenance corrective en parallèle.
- **v1.1** (cible 2027-01-15, ~44h) : PWA/offline, import URL, export PDF, i18n EN/FR, accessibilité WCAG AA, tests E2E couvrant v1.0 (anti-régression avant v2.0). Sprints S0–S6 dans `docs/MVP-EXEC.md`.
- **v2.0** (cible 2027-06-30, ~52h) : planning auto IA, nutrition (OpenFoodFacts), multi-households, partage public de recettes, cookbook. Feature flags `multiHouseholdsEnabled`/`nutritionEnabled`/`cookbooksEnabled`. Sprints S7–S11 dans `docs/MVP-EXEC.md`.
- **Skills à créer** (via skill-creator, sprint S0) : `scaffold-ddd-feature`, `e2e-test-gen`, `i18n-extract`, `accessibility-audit`, `performance-audit`, `recipe-migration` (optionnel). Voir `docs/PDL.md` §11 et `docs/MVP-EXEC.md` Sprint S0.
- **MCP** : Playwright, Context7, GitHub, Filesystem, Sequential Thinking (install Sprint S0 / T6). Custom `bonap-nutrition`, `bonap-pdf` envisagés en v2.0.

## 12bis. Site vitrine (`website/`) — analytics Aynalytics

Projet séparé (React 18 + Vite 5, deps propres : `cd website && npm ci`, sinon `tsc` résout les `node_modules` de l'app — lucide 1.x sans icône `Github`). Image `ghcr.io/aymericlefeyer/bonap-website` (`.github/workflows/website.yml`). L'app Bonap elle-même n'a **pas** d'analytics.

- `website/src/lib/aynalytics.ts` (`initAynalytics()` dans `main.tsx`) injecte `/_ay/sdk.js` puis `init({ persistence: 'local', autoClicks: false, outboundLinks: true, classifyLink })`. Un `screen` par route (react-router → `pushState`).
- Liens sortants classés : `github_click { repo: 'owner/repo' }`, `mealie_click`, sinon `outbound_click` ; tous avec `url`, `host`, `text`, `section`. `section` vient de `data-ay-section` : `navbar`, `footer`, `docs-header`, `docs-content`, `hero`, `origins`, `features`, `install`, `more` (nouveau bloc = nouvel attribut).
- `code_copy { page, language, command (1re ligne, 200 car.) }` : bouton Copier de `CodeBlock` (docs).
- **Proxy** `location ^~ /_ay/` (`website/nginx.conf`) → `http://aynalytics-collector:8080` (réseau Docker `pangolin`, résolu à la requête : collector arrêté = 502 sur `/_ay/` seulement). Le `^~` est obligatoire : sans lui, la regex des assets (`\.js$`) capterait `/_ay/sdk.js` → 404.
- Variables GitHub (`vars.*`, pas secrets) passées en build-args : `VITE_AYNALYTICS_SITE_KEY` (`ay_pk_...`, absente = inactif) et `VITE_AYNALYTICS_URL` (facultative, `/_ay`).

## 13. Références livrables

`docs/MVP-SCOPE.md` (cadrage produit) · `docs/PDL.md` (architecture DDD + modules + séquencement) · `docs/SDLC.md` (méthodologie Kanban-solo, DoR/DoD, CI/CD) · `docs/ROADMAP.md` (v1.1/v2.0 jalons + risques) · `docs/MVP-EXEC.md` (sprints S0–S11 + tickets). Présupposition d'exécution : **solo + Claude Code + sous-agents IA spécialisés créés via skill-creator en local** — pas d'équipe humaine.