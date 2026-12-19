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
  batchSize = 10,
}) {
  const sentinelRef = useRef(null);
  const triggeredRef = useRef(false);

  useEffect(() => {
    triggeredRef.current = false;
    if (!hasMore || isLoadingMore || typeof onLoadMore !== "function") return;
    const node = sentinelRef.current;
    if (!node) return;

    let rafId = null;
    const fireLoadMore = () => {
      if (triggeredRef.current) return;
      triggeredRef.current = true;
      onLoadMore();
    };

    const checkPosition = () => {
      if (triggeredRef.current) return;
      const rect = node.getBoundingClientRect();
      if (rect.top <= (window.innerHeight || document.documentElement.clientHeight) + 220) {
        fireLoadMore();
      }
    };

    const handleScrollOrResize = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        checkPosition();
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          fireLoadMore();
        }
      },
      { root: null, rootMargin: "220px", threshold: 0 }
    );

    observer.observe(node);
    window.addEventListener("scroll", handleScrollOrResize, { passive: true, capture: true });
    window.addEventListener("resize", handleScrollOrResize, { passive: true });
    handleScrollOrResize();

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [hasMore, isLoadingMore, onLoadMore, loadedCount]);

  if (!hasMore && !isLoadingMore) return null;

  if (asTableRow) {
    return (
      <tr ref={sentinelRef}>
        <td colSpan={colSpan} style={{ textAlign: "center", padding: isLoadingMore ? "12px" : "2px", borderBottom: "none" }}>
          {isLoadingMore && (
            <span style={{ fontSize: "12px", color: "var(--adm-text-muted)" }}>
              Loading next {batchSize}...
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
      {isLoadingMore ? <span key="loading-more">Loading next {batchSize}...</span> : null}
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
  batchSize = 10,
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
          <span className="adm-text-muted">Loading next {batchSize}...</span>
        ) : hasMore ? (
          <>
            <span className="adm-text-muted">Scroll down for more</span>
            <button
              type="button"
              className="adm-page-btn"
              onClick={onLoadMore}
            >
              Load {batchSize} more
            </button>
          </>
        ) : loadedCount > 0 ? (
          <span className="adm-text-muted">All {effectiveTotal} loaded</span>
        ) : null}
      </div>
    </div>
  );
}
