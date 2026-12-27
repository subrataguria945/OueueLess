import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router";
import { API_BASE_URL, authFetch, getAccessToken } from "../apiClient";
import {
  getNotificationPermission,
  isPushSupported,
  subscribeToPushNotifications,
} from "../pushNotifications";
import "./NotificationBell.css";

const PAGE_SIZE = 10;

function normalizeNotificationsResponse(data) {
  const rawList =
    (Array.isArray(data?.notifications) && data.notifications) ||
    (Array.isArray(data?.items) && data.items) ||
    (Array.isArray(data?.data?.notifications) && data.data.notifications) ||
    (Array.isArray(data?.data?.items) && data.data.items) ||
    (Array.isArray(data?.data) && data.data) ||
    (Array.isArray(data) && data) ||
    [];

  const items = rawList.map((n, idx) => ({
    id: n?.notification_id ?? n?.id ?? `notif-${idx}`,
    title: n?.title || n?.heading || "QueueLess Update",
    body: n?.body || n?.message || n?.content || "",
    url: n?.url || n?.link || n?.data?.url || n?.data?.link || "",
    isRead: Boolean(n?.is_read ?? n?.read ?? n?.read_at),
    createdAt: n?.created_at || n?.createdAt || n?.timestamp || null,
  }));

  const serverUnread =
    data?.unread_count ?? data?.unreadCount ?? data?.data?.unread_count;
  const unreadCount = Number.isFinite(Number(serverUnread))
    ? Number(serverUnread)
    : items.filter((item) => !item.isRead).length;

  const totalRaw = data?.total ?? data?.total_count ?? data?.data?.total;
  const hasMoreRaw = data?.has_more ?? data?.hasMore ?? data?.data?.has_more;

  return {
    items,
    unreadCount,
    total: Number.isFinite(Number(totalRaw)) ? Number(totalRaw) : null,
    hasMoreFlag: typeof hasMoreRaw === "boolean" ? hasMoreRaw : null,
    rawLength: rawList.length,
  };
}

function mergeUniqueNotifications(existing, incoming) {
  const seen = new Set();
  const merged = [];
  for (const item of [...existing, ...incoming]) {
    const key = String(item.id);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

function formatRelativeTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function notifyNotificationsChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ql:notifications-refresh"));
  }
}

export function NotificationBell() {
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const listRef = useRef(null);

  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [pushPerm, setPushPerm] = useState(() => getNotificationPermission());
  const [isEnablingPush, setIsEnablingPush] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const hasToken = Boolean(getAccessToken());

  const updateScrollButtons = useCallback(() => {
    const el = listRef.current;
    if (!el) {
      setShowScrollTop(false);
      setShowScrollBottom(false);
      return;
    }
    const canScroll = el.scrollHeight > el.clientHeight + 8;
    setShowScrollTop(canScroll && el.scrollTop > 40);
    setShowScrollBottom(canScroll && el.scrollTop + el.clientHeight < el.scrollHeight - 24);
  }, []);

  const fetchNotifications = useCallback(async ({ silent = false, offset = 0, append = false } = {}) => {
    if (!getAccessToken()) {
      setItems([]);
      setUnreadCount(0);
      setHasMore(false);
      return;
    }
    if (append) {
      setIsLoadingMore(true);
    } else if (!silent) {
      setIsLoading(true);
    }
    try {
      const res = await authFetch(
        `${API_BASE_URL}/users/notifications?limit=${PAGE_SIZE}&offset=${offset}`,
        { method: "GET" }
      );
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (!data) return;
      const normalized = normalizeNotificationsResponse(data);

      setItems((prev) => {
        const nextList = append
          ? mergeUniqueNotifications(prev, normalized.items)
          : offset === 0 && prev.length > PAGE_SIZE
          ? mergeUniqueNotifications(normalized.items, prev)
          : normalized.items;

        const nextHasMore =
          normalized.hasMoreFlag !== null
            ? normalized.hasMoreFlag
            : normalized.total !== null
            ? nextList.length < normalized.total
            : normalized.rawLength === PAGE_SIZE;
        setHasMore((curr) => (curr === nextHasMore ? curr : nextHasMore));

        if (
          !append &&
          prev.length === nextList.length &&
          prev.every(
            (p, idx) =>
              String(p.id) === String(nextList[idx].id) &&
              p.isRead === nextList[idx].isRead &&
              p.title === nextList[idx].title &&
              p.body === nextList[idx].body
          )
        ) {
          return prev;
        }
        return nextList;
      });
      setUnreadCount((prev) =>
        prev === normalized.unreadCount ? prev : normalized.unreadCount
      );
    } catch {
      // Ignore transient network errors for background bell refresh
    } finally {
      if (append) {
        setIsLoadingMore(false);
      } else if (!silent) {
        setIsLoading(false);
      }
    }
  }, []);

  const handleLoadMore = useCallback(() => {
    if (isLoadingMore || !hasMore || isLoading) return;
    fetchNotifications({ offset: items.length, append: true });
  }, [isLoadingMore, hasMore, isLoading, fetchNotifications, items.length]);

  const handleListScroll = useCallback(() => {
    updateScrollButtons();
    const el = listRef.current;
    if (!el || isLoadingMore || isLoading || !hasMore) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 60) {
      handleLoadMore();
    }
  }, [updateScrollButtons, isLoadingMore, isLoading, hasMore, handleLoadMore]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const raf = requestAnimationFrame(updateScrollButtons);
    return () => cancelAnimationFrame(raf);
  }, [isOpen, items, isLoading, isLoadingMore, updateScrollButtons]);

  useEffect(() => {
    if (!hasToken) return undefined;
    fetchNotifications({ silent: true });

    const handleRefresh = () => {
      fetchNotifications({ silent: true });
    };
    const handleVisibility = () => {
      setPushPerm(getNotificationPermission());
      if (document.visibilityState === "visible") {
        fetchNotifications({ silent: true });
      }
    };
    const handleFocus = () => {
      setPushPerm(getNotificationPermission());
      fetchNotifications({ silent: true });
    };
    const handleSwMessage = (event) => {
      if (event?.data?.type === "QL_PUSH_RECEIVED") {
        fetchNotifications({ silent: true });
      }
    };

    window.addEventListener("ql:notifications-refresh", handleRefresh);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleSwMessage);
    }

    let notifPermObj = null;
    if (isPushSupported() && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "notifications" })
        .then((status) => {
          notifPermObj = status;
          status.onchange = () => setPushPerm(getNotificationPermission());
        })
        .catch(() => {});
    }

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchNotifications({ silent: true });
      }
    }, 15000);

    return () => {
      clearInterval(interval);
      if (notifPermObj) notifPermObj.onchange = null;
      window.removeEventListener("ql:notifications-refresh", handleRefresh);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleSwMessage);
      }
    };
  }, [hasToken, fetchNotifications]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [isOpen]);

  const handleToggle = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        setPushPerm(getNotificationPermission());
        fetchNotifications({ silent: items.length > 0 });
      }
      return next;
    });
  };

  const handleMarkOneRead = async (item) => {
    if (!item.isRead && item.id && !String(item.id).startsWith("notif-")) {
      try {
        const res = await authFetch(
          `${API_BASE_URL}/users/notifications/${encodeURIComponent(item.id)}/read`,
          { method: "PATCH" }
        );
        if (res.ok) {
          setItems((prev) =>
            prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
          );
          setUnreadCount((prev) => Math.max(0, prev - 1));
        }
      } catch {
        // Ignore network error
      }
    }

    if (item.url) {
      setIsOpen(false);
      if (/^https?:\/\//i.test(item.url)) {
        window.location.href = item.url;
      } else {
        navigate(item.url);
      }
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || isMarkingAll) return;
    setIsMarkingAll(true);
    try {
      const res = await authFetch(`${API_BASE_URL}/users/notifications/read-all`, {
        method: "PATCH",
      });
      if (res.ok) {
        setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadCount(0);
      }
    } catch {
      // Ignore network error
    } finally {
      setIsMarkingAll(false);
    }
  };

  const handleEnablePush = async () => {
    setIsEnablingPush(true);
    try {
      await subscribeToPushNotifications({ requestPermission: true });
      setPushPerm(getNotificationPermission());
    } catch {
      setPushPerm(getNotificationPermission());
    } finally {
      setIsEnablingPush(false);
    }
  };

  if (!hasToken) return null;

  return (
    <div className="ql-bell-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`ql-bell-btn ${isOpen ? "open" : ""}`}
        onClick={handleToggle}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={isOpen}
        title="Notifications"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="ql-bell-badge">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="ql-bell-panel" role="dialog" aria-label="Notifications">
          <div className="ql-bell-head">
            <strong>Notifications</strong>
            {unreadCount > 0 && (
              <button
                type="button"
                className="ql-bell-mark-all"
                onClick={handleMarkAllRead}
                disabled={isMarkingAll}
              >
                {isMarkingAll ? "Updating..." : "Mark all read"}
              </button>
            )}
          </div>

          {isPushSupported() && pushPerm === "default" && (
            <div className="ql-bell-push-bar">
              <span>Turn on browser push alerts</span>
              <button
                type="button"
                onClick={handleEnablePush}
                disabled={isEnablingPush}
              >
                {isEnablingPush ? "..." : "Allow"}
              </button>
            </div>
          )}

          <div className="ql-bell-list-wrap">
            <div
              className="ql-bell-list"
              ref={listRef}
              onScroll={handleListScroll}
            >
              {isLoading && items.length === 0 ? (
                <div className="ql-bell-empty">Loading notifications...</div>
              ) : items.length === 0 ? (
                <div className="ql-bell-empty">No notifications yet.</div>
              ) : (
                <>
                  {items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`ql-bell-item ${item.isRead ? "read" : "unread"}`}
                      onClick={() => handleMarkOneRead(item)}
                    >
                      <span className="ql-bell-dot" aria-hidden="true" />
                      <span className="ql-bell-content">
                        <span className="ql-bell-title-row">
                          <strong>{item.title}</strong>
                          {item.createdAt && (
                            <small>{formatRelativeTime(item.createdAt)}</small>
                          )}
                        </span>
                        {item.body && <span className="ql-bell-body">{item.body}</span>}
                      </span>
                    </button>
                  ))}

                  {isLoadingMore && (
                    <div className="ql-bell-load-more-wrap">
                      <span className="ql-bell-empty" style={{ padding: "8px 0" }}>
                        Loading more notifications...
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>

            {(showScrollTop || showScrollBottom) && (
              <div className="ql-bell-scroll-btns">
                {showScrollTop && (
                  <button
                    type="button"
                    className="ql-bell-scroll-btn"
                    aria-label="Scroll to top"
                    title="Go to top"
                    onClick={() => {
                      listRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="18 15 12 9 6 15" />
                    </svg>
                  </button>
                )}
                {showScrollBottom && (
                  <button
                    type="button"
                    className="ql-bell-scroll-btn"
                    aria-label="Scroll to bottom"
                    title="Go to bottom"
                    onClick={() => {
                      const el = listRef.current;
                      if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
