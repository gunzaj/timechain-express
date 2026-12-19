import type { Theme } from './config';

// Browser chrome colour for each paper tone. Keep in step with the --paper
// value in app.css so the phone status bar blends with the page.
const THEME_COLOURS: Record<Theme, string> = {
  paper: '#fbf7ef',
  mint: '#f2f7f1',
  sky: '#eef5fb',
  peach: '#fdf2ec',
  lilac: '#f4f0fb',
  midnight: '#101c2c',
};

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOURS[theme]);
}
