import { useState, useRef } from "react";
import { useOwner } from "../useOwner";

export function OwnerProfilePage() {
  const { ownerProfile, updateOwnerProfile, changeOwnerPassword, handleLogout } = useOwner();
  const fileRef = useRef(null);

  const [form, setForm] = useState({
    name: ownerProfile.name || "",
    phone: ownerProfile.phone || "",
    address: ownerProfile.address || "",
    avatarImg: ownerProfile.avatarImg || "",
  });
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
          <h1 className="adm-page-title">Owner Profile &amp; Settings</h1>
          <p className="adm-page-desc">
            Update your merchant profile details, photo, and account password.
          </p>
        </div>
        <button type="button" className="adm-btn adm-btn-secondary" onClick={handleLogout}>
          Sign Out
        </button>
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
                alt={form.name || ownerProfile.name}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              (form.name || ownerProfile.name || "O").charAt(0).toUpperCase()
            )}
          </div>

          <h3 style={{ margin: "0 0 4px", fontSize: "17px", color: "var(--adm-text)" }}>
            {form.name || ownerProfile.name}
          </h3>
          <div style={{ fontSize: "12.5px", color: "var(--adm-text-muted)", marginBottom: "10px" }}>
            {ownerProfile.email || "No email"}
          </div>

          <div style={{ display: "flex", justifyContent: "center", gap: "6px", flexWrap: "wrap", marginBottom: "14px" }}>
            <span className="adm-badge adm-badge-role-admin">{ownerProfile.role}</span>
            {ownerProfile.ownerId && (
              <span className="adm-badge adm-badge-neutral">Owner #{ownerProfile.ownerId}</span>
            )}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleAvatarUpload}
          />

          <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap" }}>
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
                onClick={() => setForm((prev) => ({ ...prev, avatarImg: "" }))}
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div className="adm-card" style={{ padding: "22px" }}>
            <h3 style={{ margin: "0 0 14px", fontSize: "15px", color: "var(--adm-text)" }}>
              Business Contact Details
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
