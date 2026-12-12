import { describe, expect, it } from "vitest"
import { isSocialVideoUrl } from "./socialVideo.ts"

describe("isSocialVideoUrl", () => {
  it("reconnaît Instagram, Facebook, TikTok et YouTube", () => {
    expect(isSocialVideoUrl("https://www.instagram.com/reel/abc/")).toBe(true)
    expect(isSocialVideoUrl("https://m.facebook.com/watch/?v=1")).toBe(true)
    expect(isSocialVideoUrl("https://fb.watch/xyz")).toBe(true)
    expect(isSocialVideoUrl("https://vm.tiktok.com/abc")).toBe(true)
    expect(isSocialVideoUrl("https://youtu.be/abc")).toBe(true)
  })

  it("ignore les sites de recettes et les textes invalides", () => {
    expect(isSocialVideoUrl("https://www.marmiton.org/recettes/x.aspx")).toBe(false)
    expect(isSocialVideoUrl("https://notinstagram.com/x")).toBe(false)
    expect(isSocialVideoUrl("pas une url")).toBe(false)
  })
})
