export type ThemeChoice = "system" | "light" | "dark";

export const THEME_KEY = "money.theme";

export function readChoice(getStorage: () => Pick<Storage, "getItem">): ThemeChoice {
  let stored: string | null;
  try {
    stored = getStorage().getItem(THEME_KEY);
  } catch {
    // Storage blocked: the system setting wins, as the spec says.
    return "system";
  }
  return stored === "light" || stored === "dark" ? stored : "system";
}

export function writeChoice(
  getStorage: () => Pick<Storage, "setItem" | "removeItem">,
  choice: ThemeChoice,
): boolean {
  try {
    const storage = getStorage();
    if (choice === "system") {
      storage.removeItem(THEME_KEY);
    } else {
      storage.setItem(THEME_KEY, choice);
    }
    return true;
  } catch {
    // Storage blocked: the choice lasts only for this page, and the caller is told.
    return false;
  }
}

export function themeAttribute(choice: ThemeChoice): "light" | "dark" | null {
  return choice === "system" ? null : choice;
}

export function effectiveTheme(choice: ThemeChoice, prefersDark: boolean): "light" | "dark" {
  return themeAttribute(choice) ?? (prefersDark ? "dark" : "light");
}

export function applyChoice(root: { dataset: DOMStringMap }, choice: ThemeChoice): void {
  const attribute = themeAttribute(choice);
  if (attribute === null) {
    delete root.dataset["theme"];
  } else {
    root.dataset["theme"] = attribute;
  }
}
