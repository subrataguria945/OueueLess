import { useState, useRef } from "react";
import { API_BASE_URL, authFetch, formatApiError } from "../apiClient";
import { formatMemberSince, formatName } from "../authRole";

/**
 * Staff Profile & Password Management view using the shared adm-/own- portal layout.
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

  return (
    <div className="adm-page-body">
      <div
        className="adm-page-header"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 className="adm-page-title">Staff Profile &amp; Settings</h1>
          <p className="adm-page-desc">
            Manage your staff details, assigned counter workspace, photo, and account password.
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button type="button" className="adm-btn adm-btn-secondary" onClick={onBackToDesk}>
            ← Counter Desk
          </button>
          <button type="button" className="adm-btn adm-btn-secondary" onClick={onLogout}>
            Sign Out
          </button>
        </div>
      </div>

      <div className="own-profile-grid">
        <div className="adm-card" style={{ padding: "22px", textAlign: "center" }}>
          <div
            style={{
              width: "84px",
              height: "84px",
              borderRadius: "50%",
              margin: "0 auto 12px",
              overflow: "hidden",
              background: "var(--adm-accent)",
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "30px",
              fontWeight: 700,
              border: "3px solid var(--adm-border)",
            }}
          >
            {form.avatarImg ? (
              <img
                src={form.avatarImg}
                alt={form.name || staffProfile?.name || "Staff"}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              displayInitial
            )}
          </div>

          <h3 style={{ margin: "0 0 4px", fontSize: "17px", color: "var(--adm-text)" }}>
            {form.name || staffProfile?.name || "Counter Staff"}
          </h3>
          <div style={{ fontSize: "12.5px", color: "var(--adm-text-muted)", marginBottom: "10px" }}>
            {staffProfile?.email || "No email"}
          </div>

          <div style={{ display: "flex", justifyContent: "center", gap: "6px", flexWrap: "wrap", marginBottom: "14px" }}>
            <span className="adm-badge adm-badge-role-admin">Counter Staff</span>
            {staffId && <span className="adm-badge adm-badge-neutral">Staff #{staffId}</span>}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleAvatarUpload}
          />

          <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap", marginBottom: "18px" }}>
            <button
              type="button"
              className="adm-btn adm-btn-sm adm-btn-secondary"
              onClick={() => fileRef.current?.click()}
            >
              Upload Photo
            </button>
            {form.avatarImg && (
              <button
                type="button"
                className="adm-btn adm-btn-sm adm-btn-secondary"
                style={{ color: "#dc2626" }}
                onClick={() => setDraft((prev) => ({ ...prev, avatarImg: "" }))}
              >
                Remove
              </button>
            )}
          </div>

          <div
            style={{
              textAlign: "left",
              padding: "12px 14px",
              borderRadius: "10px",
              background: "var(--adm-surface-subtle)",
              border: "1px solid var(--adm-border)",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              fontSize: "12.5px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
              <span style={{ color: "var(--adm-text-muted)" }}>Assigned Shop</span>
              <strong style={{ color: "var(--adm-text)", textAlign: "right" }}>
                {shopId ? `${shopName || `Shop #${shopId}`}` : "Unassigned"}
              </strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
              <span style={{ color: "var(--adm-text-muted)" }}>Active Counter</span>
              <strong style={{ color: joinedCounter ? "#059669" : "var(--adm-text-muted)" }}>
                {joinedCounter ? joinedCounter.name : "Not Seated"}
              </strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
              <span style={{ color: "var(--adm-text-muted)" }}>Member Since</span>
              <strong style={{ color: "var(--adm-text)" }}>{memberSinceText}</strong>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div className="adm-card" style={{ padding: "22px" }}>
            <h3 style={{ margin: "0 0 14px", fontSize: "15px", color: "var(--adm-text)" }}>
              Personal &amp; Contact Details
            </h3>

            {error && (
              <div className="adm-modal-alert" style={{ marginBottom: "14px" }}>
                <span>⚠️</span>
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit}>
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

              <div style={{ marginTop: "18px", display: "flex", justifyContent: "flex-end" }}>
                <button type="submit" className="adm-btn adm-btn-primary" disabled={isSaving}>
                  {isSaving ? "Saving..." : "Save Profile Changes"}
                </button>
              </div>
            </form>
          </div>

          <div className="adm-card" style={{ padding: "22px" }}>
            <h3 style={{ margin: "0 0 14px", fontSize: "15px", color: "var(--adm-text)" }}>
              Security &amp; Password
            </h3>

            {passError && (
              <div className="adm-modal-alert" style={{ marginBottom: "14px" }}>
                <span>⚠️</span>
                <span>{passError}</span>
              </div>
            )}

            <form onSubmit={handlePasswordSubmit}>
              <div className="adm-form-grid-2">
                <div className="adm-field" style={{ gridColumn: "1 / -1" }}>
                  <label className="adm-label">Current Password</label>
                  <input
                    type="password"
                    className="adm-input"
                    value={passForm.oldPassword}
                    onChange={(e) => setPassForm({ ...passForm, oldPassword: e.target.value })}
                  />
                </div>

                <div className="adm-field">
                  <label className="adm-label">New Password</label>
                  <input
                    type="password"
                    className="adm-input"
                    value={passForm.newPassword}
                    onChange={(e) => setPassForm({ ...passForm, newPassword: e.target.value })}
                  />
                </div>

                <div className="adm-field">
                  <label className="adm-label">Confirm New Password</label>
                  <input
                    type="password"
                    className="adm-input"
                    value={passForm.confirmPassword}
                    onChange={(e) =>
                      setPassForm({ ...passForm, confirmPassword: e.target.value })
                    }
                  />
                </div>
              </div>

              <div style={{ marginTop: "18px", display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="submit"
                  className="adm-btn adm-btn-secondary"
                  disabled={isChangingPass}
                >
                  {isChangingPass ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
