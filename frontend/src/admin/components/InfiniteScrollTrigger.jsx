import { useEffect, useRef } from "react";

/**
 * Observes a bottom sentinel element and triggers onLoadMore() when scrolled into view.
 */
export function InfiniteScrollSentinel({
  hasMore,
  isLoadingMore,
  onLoadMore,
  asTableRow = false,
  colSpan = 8,
  loadedCount = 0,
}) {
  const sentinelRef = useRef(null);

  useEffect(() => {
    if (!hasMore || isLoadingMore || typeof onLoadMore !== "function") return;
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMore();
        }
      },
      { root: null, rootMargin: "160px", threshold: 0 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, onLoadMore, loadedCount]);

  if (!hasMore && !isLoadingMore) return null;

  if (asTableRow) {
    return (
      <tr ref={sentinelRef}>
        <td colSpan={colSpan} style={{ textAlign: "center", padding: isLoadingMore ? "12px" : "2px", borderBottom: "none" }}>
          {isLoadingMore && (
            <span style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>
              Loading next 10...
            </span>
          )}
        </td>
      </tr>
    );
  }

  return (
    <div
      ref={sentinelRef}
      style={{
        height: isLoadingMore ? "36px" : "8px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "12px",
        color: "var(--adm-text-muted)",
      }}
    >
      {isLoadingMore ? <span key="loading-more">Loading next 10...</span> : null}
    </div>
  );
}

/**
 * Displays loaded count, scroll status, and an optional Load more fallback button.
 */
export function InfiniteScrollFooter({
  loadedCount,
  totalCount,
  hasMore,
  isLoadingMore,
  onLoadMore,
  itemLabel = "items",
  className = "adm-table-footer",
}) {
  const effectiveTotal = Math.max(loadedCount, totalCount || 0);

  return (
    <div className={className}>
      <span>
        <span>Showing </span>
        <strong>{loadedCount}</strong>
        {effectiveTotal > loadedCount ? (
          <span key="total-part">
            <span> of </span>
            <strong>{effectiveTotal}</strong>
          </span>
        ) : null}
        <span> {itemLabel}</span>
      </span>

      <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
        {isLoadingMore ? (
          <span className="adm-text-muted">Loading next 10...</span>
        ) : hasMore ? (
          <>
            <span className="adm-text-muted">Scroll down for more</span>
            <button
              type="button"
              className="adm-page-btn"
              onClick={onLoadMore}
            >
              Load 10 more
            </button>
          </>
        ) : loadedCount > 0 ? (
          <span className="adm-text-muted">All {effectiveTotal} loaded</span>
        ) : null}
      </div>
    </div>
  );
}
