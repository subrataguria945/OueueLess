import { useCustomerTheme } from "../customer/useCustomerTheme";
import "./CustomerThemeToggle.css";

export function CustomerThemeToggle({ className = "" }) {
  const { isDark, toggleTheme } = useCustomerTheme();

  return (
    <button
      type="button"
      className={`ql-theme-toggle-btn ${isDark ? "is-dark" : "is-light"} ${className}`.trim()}
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
    >
      {isDark ? (
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4.5" />
          <line x1="12" y1="2.2" x2="12" y2="4.4" />
          <line x1="12" y1="19.6" x2="12" y2="21.8" />
          <line x1="4.93" y1="4.93" x2="6.49" y2="6.49" />
          <line x1="17.51" y1="17.51" x2="19.07" y2="19.07" />
          <line x1="2.2" y1="12" x2="4.4" y2="12" />
          <line x1="19.6" y1="12" x2="21.8" y2="12" />
          <line x1="4.93" y1="19.07" x2="6.49" y2="17.51" />
          <line x1="17.51" y1="6.49" x2="19.07" y2="4.93" />
        </svg>
      ) : (
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      )}
    </button>
  );
}
