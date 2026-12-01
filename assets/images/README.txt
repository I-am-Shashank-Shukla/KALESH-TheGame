OPTIONAL MEME FLASH IMAGE ASSETS
================================

This folder holds optional PNG/WebP meme flash overlays for future troll levels (e.g., sudden jump-scare/roast cards on fake exits or betrayal triggers).

Recommended conventions:
- Keep filenames lowercase with underscores (e.g., `gaddari_card.png`).
- Keep image dimensions lightweight (<= 640px wide) so they render instantly over the 960x540 stage without layout shift.
- Future level modules can render them via `api.ui.spawnTrapPopup(...)` or preloaded `Image` objects in `onRender(ctx, api)`.
