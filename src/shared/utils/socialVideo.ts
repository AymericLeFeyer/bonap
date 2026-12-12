// Vidéos de recettes sur les réseaux sociaux : pas de données de recette dans
// la page, seul Mealie sait les importer (téléchargement + transcription par
// son IA). Issue #207.
const SOCIAL_VIDEO_HOSTS = [
  "instagram.com",
  "facebook.com",
  "fb.watch",
  "tiktok.com",
  "youtube.com",
  "youtu.be",
  "threads.net",
]

export function isSocialVideoUrl(raw: string): boolean {
  let host: string
  try {
    host = new URL(raw.trim()).hostname.toLowerCase()
  } catch {
    return false
  }
  return SOCIAL_VIDEO_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`))
}
