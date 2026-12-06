/**
 * Self-hosted fonts (latin subset, variable weight) served from
 * `public/assets/fonts/`. Both ship with the build so the game never waits on
 * a Google Fonts request during boot.
 */
export const FONT_DISPLAY =
  "'Rubik', 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const FONT_BODY =
  "'Inter', 'Rubik', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

const INTER_WEIGHTS: readonly number[] = [400, 500, 600, 700];
const RUBIK_WEIGHTS: readonly number[] = [500, 600, 700, 800];

/**
 * Resolve before the first Pixi Text is created; canvas text bakes its glyph
 * atlas once and would otherwise keep the fallback metrics.
 */
export async function loadGameFonts(): Promise<void> {
  if (typeof document === 'undefined' || document.fonts === undefined) {
    return;
  }
  try {
    await Promise.all([
      ...INTER_WEIGHTS.map((weight) => document.fonts.load(`${weight} 16px Inter`)),
      ...RUBIK_WEIGHTS.map((weight) => document.fonts.load(`${weight} 16px Rubik`)),
    ]);
  } catch {
    // Network/file failure falls back to the system stack baked into FONT_*.
  }
}
