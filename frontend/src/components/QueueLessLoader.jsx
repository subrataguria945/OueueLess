import "./QueueLessLoader.css";

/**
 * Modern QueueLess branded loader used across Login preload,
 * Customer shop/search pages, and Owner management views.
 */
export function QueueLessLoader({
  title = "Loading...",
  subtitle = "",
  fullScreen = false,
  compact = false,
}) {
  const inner = (
    <>
      <div className={`ql-loader-mark ${compact ? "compact" : ""}`} aria-hidden="true">
        <span className="ql-loader-halo" />
        <svg className="ql-loader-logo" viewBox="0 0 40 40" fill="none">
          <circle cx="20" cy="20" r="18" fill="#1665D8" />
          <circle cx="20" cy="20" r="8.5" fill="#FFFFFF" />
          <path d="M26 26 L36 36" stroke="#1665D8" strokeWidth="6" strokeLinecap="round" />
        </svg>
      </div>

      <div className="ql-loader-copy">
        {!compact && (
          <div className="ql-loader-brand">
            Queue<span>Less</span>
          </div>
        )}
        {title && <h3 className="ql-loader-title">{title}</h3>}
        {subtitle && <p className="ql-loader-sub">{subtitle}</p>}
      </div>

      <div className={`ql-loader-track ${compact ? "compact" : ""}`} aria-hidden="true">
        <span className="ql-loader-bar" />
      </div>
    </>
  );

  if (fullScreen) {
    return (
      <div className="ql-loader-overlay" role="status" aria-live="polite">
        <div className="ql-loader-card">{inner}</div>
      </div>
    );
  }

  return (
    <div className="ql-loader-inline" role="status" aria-live="polite">
      {inner}
    </div>
  );
}
