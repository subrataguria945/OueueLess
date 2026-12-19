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
      <div className={`ql-modern-loader-orbit ${compact ? "compact" : ""}`}>
        <div className="ql-modern-loader-ring" />
        <div className="ql-modern-loader-core">Q</div>
      </div>
      {title && <h3 className="ql-modern-loader-title">{title}</h3>}
      {subtitle && <p className="ql-modern-loader-sub">{subtitle}</p>}
      <div className="ql-modern-loader-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </>
  );

  if (fullScreen) {
    return (
      <div className="ql-modern-loader-overlay" role="status" aria-live="polite">
        <div className="ql-modern-loader-card">{inner}</div>
      </div>
    );
  }

  return (
    <div className="ql-modern-loader-inline" role="status" aria-live="polite">
      {inner}
    </div>
  );
}
