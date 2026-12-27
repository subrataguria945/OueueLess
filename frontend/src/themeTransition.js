import { flushSync } from "react-dom";

let activeThemeTransition = null;

/**
 * Runs a silky-smooth GPU-composited theme switch:
 * - Desktop (fine pointer): circular reveal expanding from the clicked button.
 * - Mobile / touch devices: lightweight 220ms opacity crossfade (zero clip-path lag!).
 * Temporarily disables CSS transitions so the snapshot is crisp with no flicker.
 */
export function runThemeTransition(event, applyTheme) {
  if (typeof applyTheme !== "function") return;

  const prefersReduced =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  if (
    typeof document === "undefined" ||
    typeof document.startViewTransition !== "function" ||
    prefersReduced
  ) {
    applyTheme();
    return;
  }

  // Cancel any in-flight transition cleanly if user clicks rapidly
  if (activeThemeTransition) {
    try {
      activeThemeTransition.skipTransition?.();
    } catch {
      // Ignore if already finished
    }
    activeThemeTransition = null;
  }

  const isMobileOrTouch =
    window.matchMedia?.("(hover: none), (pointer: coarse)").matches ||
    window.innerWidth <= 900;

  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;

  const targetEl = event?.currentTarget;
  if (targetEl && typeof targetEl.getBoundingClientRect === "function") {
    const rect = targetEl.getBoundingClientRect();
    x = rect.left + rect.width / 2;
    y = rect.top + rect.height / 2;
  } else if (
    Number.isFinite(event?.clientX) &&
    Number.isFinite(event?.clientY)
  ) {
    x = event.clientX;
    y = event.clientY;
  }

  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const root = document.documentElement;
  root.classList.add("ql-theme-switching");

  const cleanup = () => {
    root.classList.remove("ql-theme-switching");
  };

  let transition;
  try {
    transition = document.startViewTransition(() => {
      flushSync(() => {
        applyTheme();
      });
    });
  } catch {
    cleanup();
    applyTheme();
    return;
  }

  activeThemeTransition = transition;

  transition.ready
    .then(() => {
      const keyframes = isMobileOrTouch
        ? { opacity: [0, 1] }
        : {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          };

      const anim = root.animate(keyframes, {
        duration: isMobileOrTouch ? 220 : 480,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        pseudoElement: "::view-transition-new(root)",
        fill: "forwards",
      });
      anim.finished.catch(() => {});
    })
    .catch(() => {
      // Theme already applied synchronously inside startViewTransition
    });

  transition.finished
    .catch(() => {})
    .finally(() => {
      if (activeThemeTransition === transition) {
        activeThemeTransition = null;
      }
      cleanup();
    });
}
