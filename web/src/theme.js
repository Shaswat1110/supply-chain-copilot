const KEY = "copilot-theme";
const PAGE_COLOR = { light: "#fafafa", dark: "#08090a" };

export function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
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
