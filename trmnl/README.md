# Bonap — Plugins TRMNL

Deux templates Liquid pour TRMNL BYOS. Les données sont servies par le **BFF Bonap** (`bff/`), un micro-serveur Node.js qui appelle Mealie et transforme les données.

---

## Démarrage du BFF

### Via docker-compose (avec Bonap)

Le service `bonap-trmnl` est inclus dans `docker-compose.yml`. Configurer `MEALIE_URL` et `MEALIE_TOKEN` puis :

```bash
docker compose up -d
```

Le BFF est accessible sur `http://localhost:3001`.

### Via Home Assistant

Installer l'addon **Bonap TRMNL** depuis le store HA (dépôt `AyLabsCode/aylabs-ha-addons`). Configurer l'URL Mealie et le token dans l'onglet Configuration.

---

## `planning-3days.html` — Planning sur N jours

### Endpoint à configurer dans TRMNL

```
GET http://BFF_HOST:3001/planning?days=3
```

Changer `days` pour afficher plus ou moins de jours (max 14). URL statique, jamais besoin de la mettre à jour.

### Exemple de réponse

```json
{
  "refreshed_at": "12:07",
  "days": [
    {
      "date": "2026-03-28",
      "display": "Sam. 28 mars",
      "label": "Aujourd'hui",
      "meals": [
        { "type": "lunch", "label": "Déjeuner", "empty": false, "name": "Poulet rôti",
          "calories": 650, "calories_label": "650 kcal", "image_url": "http://mealie.local:9000/api/media/recipes/UUID/images/min-original.webp",
          "emoji": "", "emoji_url": "", "others": ["Tarte aux pommes"] },
        { "type": "dinner", "label": "Dîner", "empty": true, "name": "", "calories": null, "calories_label": "",
          "image_url": "", "emoji": "", "emoji_url": "", "others": [] }
      ]
    }
  ]
}
```

- **Déjeuner et dîner sont toujours présents** : un créneau vide a `empty: true` et le template affiche « Pas encore renseigné » au lieu d'agrandir l'autre repas.
- **Un repas par créneau** : le plat ; les entrées et desserts (`[c:…]` dans la note) sont dans `others`.
- **Calories** : tag `calorie-N` de la recette (par portion) × taille de portion du repas (`[p:small]` −15 %, `[p:large]` +15 %), comme dans Bonap.
- **Image** : seulement si la recette en a une. Sinon `emoji` = emoji choisi dans Bonap (`extras.bonap_emoji`) et `emoji_url` = son image Twemoji (l'écran n'a pas forcément de police emoji).
- **`refreshed_at`** : heure de génération (fuseau `TZ`, défaut `Europe/Paris`), affichée entre parenthèses après la date.

---

## `next-meal.html` — Prochain repas avec détails

### Endpoint à configurer dans TRMNL

```
GET http://BFF_HOST:3001/next_meal
```

URL statique. Le BFF calcule automatiquement le repas le plus proche selon l'heure (8h → petit-déjeuner, 12h → déjeuner, 20h → dîner). Si un créneau n'est pas planifié, il est ignoré. Si seulement le déjeuner est planifié, il s'affiche toute la journée.

### Exemple de réponse

```json
{
  "empty": false,
  "type": "lunch",
  "label": "Déjeuner",
  "date": "2026-03-28",
  "name": "Poulet rôti",
  "refreshed_at": "12:07",
  "calories": 650,
  "calories_label": "650 kcal",
  "emoji": "",
  "emoji_url": "",
  "image_url": "http://mealie.local:9000/api/media/recipes/UUID/images/min-original.webp",
  "description": "...",
  "ingredients": ["200 g farine", "2 oeufs"],
  "instructions": ["Préchauffer le four à 200°C", "Assaisonner le poulet"]
}
```

> Si `empty: true`, le template affiche "Aucun repas prévu".

> Après une mise à jour du BFF, recopier les templates de ce dossier dans les plugins TRMNL : les anciens restent compatibles mais n'affichent ni calories, ni emoji, ni heure.

> L'image est chargée directement par le device TRMNL depuis `image_url`. Pour que ça fonctionne, le device doit être sur le même réseau que Mealie (ce qui est le cas pour un TRMNL BYOS en local).
