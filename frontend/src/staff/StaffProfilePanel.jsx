import { useState, useRef } from "react";
import { API_BASE_URL, authFetch, formatApiError } from "../apiClient";
import { formatMemberSince, formatName } from "../authRole";
import "../owner/pages/OwnerProfilePage.css";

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

/**
 * Staff Profile & Password Management view matching the Owner single-section tabbed design.
 * Saves contact updates to PATCH /users/me and password changes to PUT /auth/password.
 */
export function StaffProfilePanel({
  staffProfile,
  staffId,
  shopId,
  shopName,
  joinedCounter,
  onProfileUpdated,
  onBackToDesk,
  onLogout,
  showToast,
}) {
  const fileRef = useRef(null);
  const [activeTab, setActiveTab] = useState("details");

  const [draft, setDraft] = useState({});
  const form = {
    name: draft.name !== undefined ? draft.name : staffProfile?.name || "",
    phone: draft.phone !== undefined ? draft.phone : staffProfile?.phone || "",
    address: draft.address !== undefined ? draft.address : staffProfile?.address || "",
    avatarImg: draft.avatarImg !== undefined ? draft.avatarImg : staffProfile?.avatarImg || "",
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
        setDraft((prev) => ({ ...prev, avatarImg: reader.result }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanName = String(form.name || "").trim();
    if (!cleanName) {
      setError("Full name is required.");
      return;
    }

    setIsSaving(true);
    setError("");
    try {
      const payload = {
        fullname: cleanName,
        phone: String(form.phone || "").trim() || null,
        address: String(form.address || "").trim() || null,
        profile_image: form.avatarImg || null,
      };
      const res = await authFetch(`${API_BASE_URL}/users/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.status === "failed") {
        throw new Error(formatApiError(data, "Could not update staff profile."));
      }

      const formattedName = formatName(cleanName) || cleanName;
      if (onProfileUpdated) {
        onProfileUpdated({
          name: formattedName,
          fullname: formattedName,
          phone: payload.phone || "",
          address: payload.address || "",
          avatarImg: payload.profile_image || "",
        });
      }
      setDraft({});
      showToast?.("Staff profile updated successfully!", "success");
    } catch (err) {
      setError(err?.message || "Could not update staff profile.");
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
      const res = await authFetch(`${API_BASE_URL}/auth/password`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: staffProfile?.email || null,
          oldpassword: passForm.oldPassword,
          newpassword: passForm.newPassword,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.status === "failed") {
        throw new Error(formatApiError(data, "Could not change password."));
      }
      setPassForm({ oldPassword: "", newPassword: "", confirmPassword: "" });
      showToast?.("Password changed successfully!", "success");
    } catch (err) {
      setPassError(err?.message || "Could not change password.");
    } finally {
      setIsChangingPass(false);
    }
  };

  const displayInitial = (form.name || staffProfile?.name || "S").charAt(0).toUpperCase();
  const memberSinceText = staffProfile?.joinedDate
    ? formatMemberSince(staffProfile.joinedDate)
    : "Recently";
  const passwordsMismatch =
    passForm.confirmPassword.length > 0 && passForm.newPassword !== passForm.confirmPassword;

  return (
    <div className="adm-page-body">
      <div className="own-prof-shell">
        <div className="adm-page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="adm-page-title">Staff Profile &amp; Settings</h1>
            <p className="adm-page-desc">
              Manage your staff details, assigned counter workspace, and account password.
            </p>
          </div>
        </div>

        {/* Profile Summary Header */}
        <div className="own-prof-hero">
          <div className="own-prof-hero-left">
            <div className="own-prof-avatar-wrap">
              <div className="own-prof-avatar">
                {form.avatarImg ? (
                  <img src={form.avatarImg} alt={form.name || staffProfile?.name || "Staff"} />
                ) : (
                  displayInitial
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
              <h2 className="own-prof-name">{form.name || staffProfile?.name || "Counter Staff"}</h2>
              <div className="own-prof-email">{staffProfile?.email || "No email"}</div>
              <div className="own-prof-badges">
                <span className="adm-badge adm-badge-role-admin">Counter Staff</span>
                {staffId && <span className="adm-badge adm-badge-neutral">Staff #{staffId}</span>}
              </div>
            </div>
          </div>

          <div className="own-prof-hero-actions">
            {form.avatarImg && (
              <button
                type="button"
                className="adm-btn adm-btn-sm adm-btn-secondary"
                style={{ color: "#dc2626" }}
                onClick={() => setDraft((prev) => ({ ...prev, avatarImg: "" }))}
              >
                Remove Photo
              </button>
            )}
            <button type="button" className="adm-btn adm-btn-secondary" onClick={onBackToDesk}>
              ← Counter Desk
            </button>
            <button type="button" className="adm-btn adm-btn-secondary" onClick={onLogout}>
              Sign Out
            </button>
          </div>
        </div>

        {/* Single-Section Tabbed Card */}
        <div className="own-prof-card">
          <div className="own-prof-tabs" role="tablist" aria-label="Staff profile sections">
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
              aria-selected={activeTab === "workspace"}
              className={`own-prof-tab ${activeTab === "workspace" ? "active" : ""}`}
              onClick={() => setActiveTab("workspace")}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
              <span>Workspace</span>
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
          </div>

          <div className="own-prof-body">
            {/* Section 1: Personal & Contact Details */}
            {activeTab === "details" && (
              <form onSubmit={handleSubmit}>
                <div className="own-prof-section-head">
                  <h3>Personal &amp; Contact Details</h3>
                  <p>Keep your staff name, phone number, and address up to date.</p>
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
                      onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">Email Address</label>
                    <input type="email" disabled className="adm-input" value={staffProfile?.email || ""} />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">Phone Number</label>
                    <input
                      type="tel"
                      className="adm-input"
                      value={form.phone}
                      onChange={(e) => setDraft((prev) => ({ ...prev, phone: e.target.value }))}
                    />
                  </div>

                  <div className="adm-field">
                    <label className="adm-label">Address</label>
                    <input
                      type="text"
                      className="adm-input"
                      value={form.address}
                      onChange={(e) => setDraft((prev) => ({ ...prev, address: e.target.value }))}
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

            {/* Section 2: Assigned Counter Workspace */}
            {activeTab === "workspace" && (
              <div>
                <div className="own-prof-section-head">
                  <h3>Assigned Counter Workspace</h3>
                  <p>View your current shop assignment, active counter status, and join date.</p>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                    gap: "14px",
                  }}
                >
                  <div
                    style={{
                      padding: "16px 18px",
                      borderRadius: "12px",
                      border: "1px solid var(--adm-border, #e2e8f0)",
                      background: "var(--adm-surface-alt, #f8fafc)",
                    }}
                  >
                    <div style={{ fontSize: "12px", color: "var(--adm-text-muted, #64748b)", marginBottom: "6px" }}>
                      Assigned Shop
                    </div>
                    <strong style={{ fontSize: "15px", color: "var(--adm-text, #0f172a)" }}>
                      {shopId ? `${shopName || `Shop #${shopId}`}` : "Unassigned"}
                    </strong>
                  </div>

                  <div
                    style={{
                      padding: "16px 18px",
                      borderRadius: "12px",
                      border: "1px solid var(--adm-border, #e2e8f0)",
                      background: "var(--adm-surface-alt, #f8fafc)",
                    }}
                  >
                    <div style={{ fontSize: "12px", color: "var(--adm-text-muted, #64748b)", marginBottom: "6px" }}>
                      Active Counter
                    </div>
                    <strong
                      style={{
                        fontSize: "15px",
                        color: joinedCounter ? "#16a34a" : "var(--adm-text-muted, #64748b)",
                      }}
                    >
                      {joinedCounter ? joinedCounter.name : "Not Seated"}
                    </strong>
                  </div>

                  <div
                    style={{
                      padding: "16px 18px",
                      borderRadius: "12px",
                      border: "1px solid var(--adm-border, #e2e8f0)",
                      background: "var(--adm-surface-alt, #f8fafc)",
                    }}
                  >
                    <div style={{ fontSize: "12px", color: "var(--adm-text-muted, #64748b)", marginBottom: "6px" }}>
                      Member Since
                    </div>
                    <strong style={{ fontSize: "15px", color: "var(--adm-text, #0f172a)" }}>
                      {memberSinceText}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {/* Section 3: Security & Password */}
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
          </div>
        </div>
      </div>
    </div>
  );
}
