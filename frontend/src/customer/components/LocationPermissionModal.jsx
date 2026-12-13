export function LocationPermissionModal({
  isOpen,
  permissionStatus,
  isLocating,
  errorMessage,
  onAllow,
  onUseApproximate,
  onOpenMap,
  onClose,
}) {
  if (!isOpen) return null;

  const isDenied = permissionStatus === "denied";

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1300,
        background: "rgba(15, 23, 42, 0.56)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ql-loc-perm-title"
    >
      <div
        style={{
          width: "100%",
          maxWidth: "430px",
          background: "#ffffff",
          color: "#0f172a",
          borderRadius: "18px",
          border: "1px solid #e2e8f0",
          boxShadow: "0 24px 54px rgba(15, 23, 42, 0.24)",
          padding: "24px",
          position: "relative",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close location permission dialog"
          style={{
            position: "absolute",
            top: "14px",
            right: "14px",
            width: "30px",
            height: "30px",
            borderRadius: "50%",
            border: "1px solid #e2e8f0",
            background: "#f8fafc",
            color: "#64748b",
            fontSize: "14px",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          ✕
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "14px" }}>
          <div
            style={{
              width: "46px",
              height: "46px",
              borderRadius: "12px",
              background: isDenied ? "#fef2f2" : "#eff6ff",
              border: `1px solid ${isDenied ? "#fecaca" : "#bfdbfe"}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "22px",
              flexShrink: 0,
            }}
          >
            {isDenied ? "🚫" : "📍"}
          </div>
          <div>
            <h3
              id="ql-loc-perm-title"
              style={{ margin: 0, fontSize: "17px", fontWeight: 700, color: "#0f172a" }}
            >
              {isDenied ? "Location Access Blocked" : "Allow Location Access"}
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "#64748b" }}>
              {isDenied
                ? "Browser site permission is currently blocked"
                : "Find the closest shops & live queues near you"}
            </p>
          </div>
        </div>

        {isDenied ? (
          <div
            style={{
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "12px",
              padding: "12px 14px",
              fontSize: "13px",
              color: "#334155",
              lineHeight: 1.55,
              marginBottom: "16px",
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: "6px", color: "#0f172a" }}>
              How to enable browser location popup:
            </div>
            <ol style={{ margin: 0, paddingLeft: "18px" }}>
              <li>Click the site settings icon (🔒 or ⚙️) left of the URL bar.</li>
              <li>
                Find <strong>Location</strong> and change it to <strong>Allow</strong> (or Reset permission).
              </li>
              <li>
                Click <strong>Try Again</strong> below.
              </li>
            </ol>
          </div>
        ) : (
          <p
            style={{
              margin: "0 0 16px",
              fontSize: "13.5px",
              color: "#475569",
              lineHeight: 1.55,
            }}
          >
            Click <strong>Allow Location</strong> below and then choose <strong>Allow</strong> in your
            browser prompt so QueueLess can sort nearby shops by distance.
          </p>
        )}

        {errorMessage && (
          <div
            style={{
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#b91c1c",
              borderRadius: "10px",
              padding: "9px 12px",
              fontSize: "12.5px",
              marginBottom: "14px",
            }}
          >
            {errorMessage}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <button
            type="button"
            onClick={onAllow}
            disabled={isLocating}
            style={{
              width: "100%",
              height: "42px",
              borderRadius: "10px",
              border: "none",
              background: "#1665d8",
              color: "#ffffff",
              fontSize: "14px",
              fontWeight: 700,
              cursor: isLocating ? "not-allowed" : "pointer",
              opacity: isLocating ? 0.75 : 1,
            }}
          >
            {isLocating
              ? "Detecting your location..."
              : isDenied
              ? "Try Again"
              : "Allow Location"}
          </button>

          {isDenied && onUseApproximate && (
            <button
              type="button"
              onClick={onUseApproximate}
              disabled={isLocating}
              style={{
                width: "100%",
                height: "38px",
                borderRadius: "10px",
                border: "1px solid #bfdbfe",
                background: "#eff6ff",
                color: "#1d4ed8",
                fontSize: "13px",
                fontWeight: 600,
                cursor: isLocating ? "not-allowed" : "pointer",
              }}
            >
              🌐 Use Approximate City
            </button>
          )}

          <div style={{ display: "flex", gap: "8px" }}>
            {onOpenMap && (
              <button
                type="button"
                onClick={onOpenMap}
                style={{
                  flex: 1,
                  height: "38px",
                  borderRadius: "10px",
                  border: "1px solid #cbd5e1",
                  background: "#ffffff",
                  color: "#0f172a",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                🗺️ Pick on Map
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{
                flex: onOpenMap ? 0.7 : 1,
                height: "38px",
                borderRadius: "10px",
                border: "1px solid #e2e8f0",
                background: "#f8fafc",
                color: "#64748b",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Not Now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
