/**
 * The rendered theme flavor: what the app actually looks like.
 * Distinct from the next-themes *setting* (system | light | dark).
 */
export type ThemeFlavor = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'theme'; // next-themes' default storage key

/**
 * Synchronously resolve the effective theme, mirroring next-themes' class
 * logic (stored override, else prefers-color-scheme). Used for the map's
 * initial style fetch: next-themes' `resolvedTheme` is only defined after
 * mount, but the map must fetch the right (light/dark) style on its very
 * first render to avoid a style-swap flash.
 */
export const getEffectiveTheme = (): ThemeFlavor => {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // localStorage unavailable — fall through to the media query.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
};
