import { useState, useRef, useEffect } from "react";
import { useOwner } from "../useOwner";
import {
  getNotificationPermission,
  isPushSupported,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
} from "../../pushNotifications";
import "./OwnerProfilePage.css";

function EyeIcon({ open }) {
  return open ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function OwnerProfilePage() {
  const { ownerProfile, updateOwnerProfile, changeOwnerPassword, handleLogout } = useOwner();
  const fileRef = useRef(null);

  const [activeTab, setActiveTab] = useState("details");

  const [form, setForm] = useState({
    name: ownerProfile.name || "",
    phone: ownerProfile.phone || "",
    address: ownerProfile.address || "",
    avatarImg: ownerProfile.avatarImg || "",
  });
  const [pushStatus, setPushStatus] = useState(() => getNotificationPermission());
  const [isPushSubscribed, setIsPushSubscribed] = useState(false);
  const [isEnablingPush, setIsEnablingPush] = useState(false);
  const [pushNotice, setPushNotice] = useState("");
  const [pushError, setPushError] = useState("");

  useEffect(() => {
    if (!isPushSupported()) return undefined;
    let permObj = null;
    let mounted = true;

    const syncPushPermission = () => {
      if (!mounted) return;
      const next = getNotificationPermission();
      setPushStatus((prev) => {
        if (prev === "granted" && next !== "granted") {
          setIsPushSubscribed(false);
          unsubscribeFromPushNotifications().catch(() => {});
        }
        return next;
      });
      if (next === "granted" && navigator.serviceWorker?.getRegistration) {
        navigator.serviceWorker
          .getRegistration("/sw.js")
          .then((reg) => reg?.pushManager?.getSubscription?.())
          .then((sub) => {
            if (mounted) setIsPushSubscribed(Boolean(sub));
          })
          .catch(() => {});
      } else {
        setIsPushSubscribed(false);
      }
    };

    syncPushPermission();

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "notifications" })
        .then((status) => {
          if (!mounted) return;
          permObj = status;
          syncPushPermission();
          status.onchange = syncPushPermission;
        })
        .catch(() => {});
    }

    window.addEventListener("focus", syncPushPermission);
    document.addEventListener("visibilitychange", syncPushPermission);

    return () => {
      mounted = false;
      if (permObj) permObj.onchange = null;
      window.removeEventListener("focus", syncPushPermission);
      document.removeEventListener("visibilitychange", syncPushPermission);
    };
  }, []);

  const handleAllowNotifications = async () => {
    setPushNotice("");
    setPushError("");
    if (getNotificationPermission() === "denied") {
      setPushError(
        "Notifications are blocked in your browser. Click the site settings icon in the address bar → Notifications → Allow."
      );
      return;
    }
    setIsEnablingPush(true);
    try {
      const result = await subscribeToPushNotifications({ requestPermission: true });
      setPushStatus(getNotificationPermission());
      if (result?.ok) {
        setIsPushSubscribed(true);
        setPushNotice("Browser push notifications enabled!");
      } else {
        setIsPushSubscribed(false);
        setPushError(result?.message || "Could not enable notifications.");
      }
    } catch (err) {
      setPushStatus(getNotificationPermission());
      setIsPushSubscribed(false);
      setPushError(err.message || "Could not enable notifications.");
    } finally {
      setIsEnablingPush(false);
    }
  };

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const [passForm, setPassForm] = useState({
    oldPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showOldPass, setShowOldPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [isChangingPass, setIsChangingPass] = useState(false);
  const [passError, setPassError] = useState("");

  const handleAvatarUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("Please select an image smaller than 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setForm((prev) => ({ ...prev, avatarImg: reader.result }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    setError("");
    try {
      await updateOwnerProfile(form);
    } catch (err) {
      setError(err.message || "Could not update owner profile.");
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPassError("");
    if (!passForm.oldPassword || !passForm.newPassword) {
      setPassError("Current and new password are required.");
      return;
    }
    if (passForm.newPassword.length < 6) {
      setPassError("New password must be at least 6 characters.");
      return;
    }
    if (passForm.newPassword !== passForm.confirmPassword) {
      setPassError("New password and confirmation do not match.");
      return;
    }

    setIsChangingPass(true);
    try {
      await changeOwnerPassword({
        oldPassword: passForm.oldPassword,
        newPassword: passForm.newPassword,
      });
      setPassForm({ oldPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setPassError(err.message || "Could not change password.");
    } finally {
      setIsChangingPass(false);
    }
  };

  const isAllowedActive = pushStatus === "granted" && isPushSubscribed;
  const isDeniedState = pushStatus === "denied";
  const passwordsMismatch =
    passForm.confirmPassword.length > 0 && passForm.newPassword !== passForm.confirmPassword;

  return (
    <div className="adm-page-body">
      <div className="own-prof-shell">
        <div className="adm-page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="adm-page-title">Owner Profile &amp; Settings</h1>
            <p className="adm-page-desc">
              Manage your profile details, security, and live notification preferences.
            </p>
          </div>
        </div>

        {/* Profile Summary Header */}
        <div className="own-prof-hero">
          <div className="own-prof-hero-left">
            <div className="own-prof-avatar-wrap">
              <div className="own-prof-avatar">
                {form.avatarImg ? (
                  <img src={form.avatarImg} alt={form.name || ownerProfile.name} />
                ) : (
                  (form.name || ownerProfile.name || "O").charAt(0).toUpperCase()
                )}
              </div>
              <button
                type="button"
                className="own-prof-avatar-cam"
                onClick={() => fileRef.current?.click()}
                title="Upload profile photo"
                aria-label="Upload profile photo"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={handleAvatarUpload}
              />
            </div>

            <div className="own-prof-meta">
              <h2 className="own-prof-name">{form.name || ownerProfile.name}</h2>
              <div className="own-prof-email">{ownerProfile.email || "No email"}</div>
              <div className="own-prof-badges">
                <span className="adm-badge adm-badge-role-admin">{ownerProfile.role}</span>
                {ownerProfile.ownerId && (
                  <span className="adm-badge adm-badge-neutral">Owner #{ownerProfile.ownerId}</span>
                )}
              </div>
            </div>
          </div>

          <div className="own-prof-hero-actions">
            {form.avatarImg && (
              <button
                type="button"
                className="adm-btn adm-btn-sm adm-btn-secondary"
                style={{ color: "#dc2626" }}
                onClick={() => setForm((prev) => ({ ...prev, avatarImg: "" }))}
              >
                Remove Photo
              </button>
            )}
            <button type="button" className="adm-btn adm-btn-secondary" onClick={handleLogout}>
              Sign Out
            </button>
          </div>
        </div>

        {/* Single-Section Tabbed Card */}
        <div className="own-prof-card">
          <div className="own-prof-tabs" role="tablist" aria-label="Owner profile sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "details"}
              className={`own-prof-tab ${activeTab === "details" ? "active" : ""}`}
              onClick={() => setActiveTab("details")}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <span>Profile Details</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "security"}
              className={`own-prof-tab ${activeTab === "security" ? "active" : ""}`}
              onClick={() => setActiveTab("security")}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>Security &amp; Password</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "notifications"}
              className={`own-prof-tab ${activeTab === "notifications" ? "active" : ""}`}
              onClick={() => setActiveTab("notifications")}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              <span>Notifications</span>
            </button>
          </div>

          <div className="own-prof-body">
            {/* Section 1: Business Contact Details */}
            {activeTab === "details" && (
              <form onSubmit={handleSubmit}>
                <div className="own-prof-section-head">
                  <h3>Business Contact Details</h3>
                  <p>Keep your owner name, phone number, and business address up to date.</p>
                </div>

                {error && (
                  <div className="adm-modal-alert" style={{ marginBottom: "16px" }}>
                    <span>⚠️</span>
                    <span>{error}</span>
                  </div>
                )}

                <div className="adm-form-grid-2">
                  <div className="adm-field">
                    <label className="adm-label">Full Name</label>
                    <input
                      type="text"
                      required
                      className="adm-input"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">Email Address</label>
                    <input type="email" disabled className="adm-input" value={ownerProfile.email} />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">Phone Number</label>
                    <input
                      type="tel"
                      className="adm-input"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">Business Address</label>
                    <input
                      type="text"
                      className="adm-input"
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                    />
                  </div>
                </div>

                <div className="own-prof-footer">
                  <button type="submit" className="adm-btn adm-btn-primary" disabled={isSaving}>
                    {isSaving ? "Saving..." : "Save Profile Changes"}
                  </button>
                </div>
              </form>
            )}

            {/* Section 2: Security & Password */}
            {activeTab === "security" && (
              <form onSubmit={handlePasswordSubmit}>
                <div className="own-prof-section-head">
                  <h3>Security &amp; Password</h3>
                  <p>Use a strong password with at least 6 characters to protect your account.</p>
                </div>

                {passError && (
                  <div className="adm-modal-alert" style={{ marginBottom: "16px" }}>
                    <span>⚠️</span>
                    <span>{passError}</span>
                  </div>
                )}

                <div className="adm-form-grid-2">
                  <div className="adm-field" style={{ gridColumn: "1 / -1" }}>
                    <label className="adm-label">Current Password</label>
                    <div className="own-prof-pass-wrap">
                      <input
                        type={showOldPass ? "text" : "password"}
                        className="adm-input"
                        placeholder="Enter current password"
                        value={passForm.oldPassword}
                        onChange={(e) => setPassForm({ ...passForm, oldPassword: e.target.value })}
                      />
                      <button
                        type="button"
                        className="own-prof-pass-eye"
                        onClick={() => setShowOldPass((v) => !v)}
                        aria-label={showOldPass ? "Hide password" : "Show password"}
                      >
                        <EyeIcon open={showOldPass} />
                      </button>
                    </div>
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">New Password</label>
                    <div className="own-prof-pass-wrap">
                      <input
                        type={showNewPass ? "text" : "password"}
                        className="adm-input"
                        placeholder="At least 6 characters"
                        value={passForm.newPassword}
                        onChange={(e) => setPassForm({ ...passForm, newPassword: e.target.value })}
                      />
                      <button
                        type="button"
                        className="own-prof-pass-eye"
                        onClick={() => setShowNewPass((v) => !v)}
                        aria-label={showNewPass ? "Hide password" : "Show password"}
                      >
                        <EyeIcon open={showNewPass} />
                      </button>
                    </div>
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">Confirm New Password</label>
                    <div className="own-prof-pass-wrap">
                      <input
                        type={showConfirmPass ? "text" : "password"}
                        className="adm-input"
                        placeholder="Repeat new password"
                        value={passForm.confirmPassword}
                        onChange={(e) =>
                          setPassForm({ ...passForm, confirmPassword: e.target.value })
                        }
                      />
                      <button
                        type="button"
                        className="own-prof-pass-eye"
                        onClick={() => setShowConfirmPass((v) => !v)}
                        aria-label={showConfirmPass ? "Hide password" : "Show password"}
                      >
                        <EyeIcon open={showConfirmPass} />
                      </button>
                    </div>
                    {passwordsMismatch && (
                      <span style={{ fontSize: "12px", color: "#dc2626", marginTop: "4px", display: "block" }}>
                        Passwords do not match.
                      </span>
                    )}
                  </div>
                </div>

                <div className="own-prof-footer">
                  <button
                    type="submit"
                    className="adm-btn adm-btn-primary"
                    disabled={isChangingPass || passwordsMismatch}
                  >
                    {isChangingPass ? "Updating..." : "Update Password"}
                  </button>
                </div>
              </form>
            )}

            {/* Section 3: Notifications */}
            {activeTab === "notifications" && (
              <div>
                <div className="own-prof-section-head">
                  <h3>Notification Preferences</h3>
                  <p>Stay updated with instant booking and queue alerts on this device.</p>
                </div>

                <div
                  className={`own-prof-push-box ${
                    isAllowedActive ? "is-allowed" : isDeniedState ? "is-denied" : ""
                  }`}
                >
                  <div className="own-prof-push-copy">
                    <h4>Browser Push Notifications</h4>
                    <p>
                      {!isPushSupported()
                        ? "Your browser does not support Web Push notifications."
                        : isAllowedActive
                        ? "Push alerts are active for this device. You will receive instant queue and booking alerts."
                        : isDeniedState
                        ? "Blocked in browser settings. Click Allow Notifications for instructions."
                        : "Allow notifications to receive instant booking and queue alerts even when the tab is closed."}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary"
                    disabled={!isPushSupported() || isEnablingPush || isAllowedActive}
                    onClick={handleAllowNotifications}
                    style={
                      isAllowedActive
                        ? { background: "#16a34a", borderColor: "#16a34a", color: "#ffffff", cursor: "default" }
                        : undefined
                    }
                  >
                    {isEnablingPush
                      ? "Enabling..."
                      : isAllowedActive
                      ? "✓ Allowed"
                      : "Allow Notifications"}
                  </button>
                </div>

                {pushError && (
                  <div className="adm-modal-alert" style={{ marginTop: "14px" }}>
                    <span>⚠️</span>
                    <span>{pushError}</span>
                  </div>
                )}
                {pushNotice && (
                  <div
                    style={{
                      marginTop: "14px",
                      padding: "10px 14px",
                      borderRadius: "10px",
                      background: "rgba(22, 163, 74, 0.1)",
                      border: "1px solid rgba(22, 163, 74, 0.35)",
                      color: "#15803d",
                      fontSize: "13px",
                      fontWeight: 600,
                    }}
                  >
                    {pushNotice}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
