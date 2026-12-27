import { useEffect, useState } from "react";
import "./QueueLessSplash.css";

const INTRO_SESSION_KEY = "ql_intro_shown";
let introPlayedInMemory = false;

export function markIntroShown() {
  introPlayedInMemory = true;
  try {
    sessionStorage.setItem(INTRO_SESSION_KEY, "1");
  } catch {
    // Ignore storage errors
  }
}

export function QueueLessSplash() {
  const [visible, setVisible] = useState(() => {
    if (introPlayedInMemory) return false;
    try {
      const alreadyShown = Boolean(sessionStorage.getItem(INTRO_SESSION_KEY));
      if (!alreadyShown) {
        introPlayedInMemory = true;
        sessionStorage.setItem(INTRO_SESSION_KEY, "1");
      }
      return !alreadyShown;
    } catch {
      introPlayedInMemory = true;
      return true;
    }
  });
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (!visible) return undefined;

    markIntroShown();

    const exitTimer = setTimeout(() => {
      setExiting(true);
    }, 2050);

    const removeTimer = setTimeout(() => {
      setVisible(false);
    }, 2750);

    return () => {
      clearTimeout(exitTimer);
      clearTimeout(removeTimer);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className={`ql-splash-screen ${exiting ? "exiting" : ""}`}
      aria-label="QueueLess"
      role="presentation"
    >
      <div className="ql-splash-stack">
        <div className="ql-splash-stage" aria-hidden="true">
          {/* 4 queue dots that line up and merge into the Q logo */}
          <span className="ql-qdot d1" />
          <span className="ql-qdot d2" />
          <span className="ql-qdot d3" />
          <span className="ql-qdot d4" />

          {/* Q logo blooms from the merged center */}
          <svg className="ql-splash-logo" viewBox="0 0 40 40" fill="none">
            <circle cx="20" cy="20" r="18" fill="#1665D8" />
            <circle cx="20" cy="20" r="8.5" fill="#FFFFFF" />
            <path d="M26 26 L36 36" stroke="#1665D8" strokeWidth="6" strokeLinecap="round" />
          </svg>
        </div>

        <div className="ql-splash-wordmark">
          Queue<span>Less</span>
        </div>
      </div>
    </div>
  );
}
