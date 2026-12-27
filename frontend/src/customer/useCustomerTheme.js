import { useState, useEffect, useCallback } from "react";
import { runThemeTransition } from "../themeTransition";

const STORAGE_KEY = "ql_customer_theme";
const EVENT_NAME = "ql-customer-theme-change";

export function getStoredCustomerTheme() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyCustomerThemeToDom(theme) {
  if (typeof document === "undefined") return;
  const normalized = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-customer-theme", normalized);
}

/**
 * Shared Dark/Light mode hook for all Customer pages.
 * Syncs across components/tabs and triggers the circular button reveal animation.
 */
export function useCustomerTheme() {
  const [theme, setThemeState] = useState(() => getStoredCustomerTheme());

  useEffect(() => {
    applyCustomerThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    const syncFromStorage = () => {
      setThemeState(getStoredCustomerTheme());
    };
    const syncFromCustomEvent = (e) => {
      const next = e?.detail === "dark" ? "dark" : "light";
      setThemeState(next);
    };
    window.addEventListener("storage", syncFromStorage);
    window.addEventListener(EVENT_NAME, syncFromCustomEvent);
    return () => {
      window.removeEventListener("storage", syncFromStorage);
      window.removeEventListener(EVENT_NAME, syncFromCustomEvent);
    };
  }, []);

  const toggleTheme = useCallback((event) => {
    runThemeTransition(event, () => {
      const current = getStoredCustomerTheme();
      const next = current === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      applyCustomerThemeToDom(next);
      setThemeState(next);
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: next }));
    });
  }, []);

  return { theme, isDark: theme === "dark", toggleTheme };
}
