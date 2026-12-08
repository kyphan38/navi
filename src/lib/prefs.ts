import { applyTheme, BG_DARK, BG_LIGHT, createThemeStore, themeScript, type Theme } from '@/shared/theme/theme';

export { applyTheme, BG_DARK, BG_LIGHT, type Theme };
export const themeStore = createThemeStore('navi.theme');
export const THEME_SCRIPT = themeScript('navi.theme');
