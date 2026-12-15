const KEY = "copilot-theme";

export const THEMES = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["forest", "Forest"],
];
const PAGE_COLOR = { light: "#fafafa", dark: "#08090a", forest: "#0b1411" };

export function currentTheme() {
  const theme = document.documentElement.dataset.theme;
  return PAGE_COLOR[theme] ? theme : "light";
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAGE_COLOR[theme]);
}

export function chooseTheme(theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private mode: the choice just will not persist.
  }
  applyTheme(theme);
}
