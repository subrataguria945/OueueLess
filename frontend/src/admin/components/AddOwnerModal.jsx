import React, { useEffect } from "react";
import { useAdmin } from "../AdminContext";

export function AddOwnerModal() {
  const {
    addOwnerModalOpen,
    setAddOwnerModalOpen,
    newOwnerForm,
    setNewOwnerForm,
    isAddingOwner,
    addOwnerError,
    setAddOwnerError,
    handleAddOwnerSubmit,
  } = useAdmin();

  // Reset form whenever modal opens to prevent browser autofill or stale values
  useEffect(() => {
    if (addOwnerModalOpen) {
      setNewOwnerForm({
        fullname: "",
        name: "",
        email: "",
        phone: "",
        max_shop_count: 5,
        maxShops: 5,
        address: "",
      });
      setAddOwnerError("");
    }
  }, [addOwnerModalOpen, setNewOwnerForm, setAddOwnerError]);

  if (!addOwnerModalOpen) return null;

  const canSubmit = !isAddingOwner;

  return (
    <div className="adm-modal-backdrop" onClick={() => setAddOwnerModalOpen(false)}>
      <div className="adm-modal-dialog adm-modal-compact adm-modal-lg" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="adm-modal-header">
          <div>
            <h3 className="adm-modal-title">Register New Business Owner</h3>
            <p className="adm-modal-subtitle">Add a verified business owner to manage counter queues and outlets.</p>
          </div>
          <button
            type="button"
            className="adm-modal-close"
            onClick={() => setAddOwnerModalOpen(false)}
            title="Close modal"
          >
            ✕
          </button>
        </div>

        {addOwnerError && (
          <div className="adm-modal-alert">
            <span>⚠️</span>
            <span>{addOwnerError}</span>
          </div>
        )}

        <form onSubmit={handleAddOwnerSubmit} autoComplete="off" className="adm-modal-form">
          {/* Honeypot traps to prevent aggressive browser autofill of saved admin credentials */}
          <div style={{ position: "absolute", left: "-9999px", top: "-9999px", height: 0, width: 0, opacity: 0, overflow: "hidden" }} aria-hidden="true">
            <input type="text" name="chrome_prevent_username_autofill" tabIndex={-1} autoComplete="off" />
            <input type="password" name="chrome_prevent_password_autofill" tabIndex={-1} autoComplete="new-password" />
          </div>

          <div className="adm-modal-body">
            {/* Form Grid (2 Columns, perfectly aligned) */}
            <div className="adm-form-grid-2">
              {/* Row 1: Full Name & Email */}
              <div className="adm-field">
                <label className="adm-label">
                  Owner Full Name <span className="req">*</span>
                </label>
                <input
                  type="text"
                  required
                  name="new_owner_fullname"
                  id="new_owner_fullname"
                  autoComplete="off"
                  className="adm-input"
                  placeholder="e.g. Ramesh Kumar"
                  value={newOwnerForm.fullname || newOwnerForm.name || ""}
                  onChange={(e) => {
                    setNewOwnerForm({ ...newOwnerForm, fullname: e.target.value, name: e.target.value });
                    if (addOwnerError) setAddOwnerError("");
                  }}
                  autoFocus
                />
              </div>

              <div className="adm-field">
                <label className="adm-label">
                  Email Address <span className="req">*</span>
                </label>
                <input
                  type="email"
                  required
                  name="new_owner_email"
                  id="new_owner_email"
                  autoComplete="off"
                  className="adm-input"
                  placeholder="e.g. ramesh@example.com"
                  value={newOwnerForm.email}
                  onChange={(e) => {
                    setNewOwnerForm({ ...newOwnerForm, email: e.target.value });
                    if (addOwnerError) setAddOwnerError("");
                  }}
                />
              </div>

              {/* Row 2: Contact Phone Number & Max Shops */}
              <div className="adm-field">
                <label className="adm-label">
                  Contact Phone Number <span className="req">*</span>{" "}
                  <span style={{ fontSize: "10.5px", color: "var(--adm-text-faint)", fontWeight: "normal" }}>
                    (10 digits)
                  </span>
                </label>
                <input
                  type="tel"
                  required
                  name="new_owner_phone"
                  id="new_owner_phone"
                  maxLength={10}
                  className="adm-input"
                  placeholder="e.g. 9876543210"
                  value={newOwnerForm.phone}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 10);
                    setNewOwnerForm({ ...newOwnerForm, phone: digits });
                    if (addOwnerError) setAddOwnerError("");
                  }}
                />
              </div>

              <div className="adm-field">
                <label className="adm-label">
                  Max Shops Allowed <span className="req">*</span>
                </label>
                <input
                  type="number"
                  required
                  name="new_owner_max_shop_count"
                  id="new_owner_max_shop_count"
                  min={1}
                  max={50}
                  className="adm-input"
                  placeholder="e.g. 5"
                  value={newOwnerForm.max_shop_count ?? newOwnerForm.maxShops ?? 5}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setNewOwnerForm({
                      ...newOwnerForm,
                      max_shop_count: isNaN(val) ? "" : val,
                      maxShops: isNaN(val) ? "" : val,
                    });
                    if (addOwnerError) setAddOwnerError("");
                  }}
                />
              </div>

              {/* Row 3: Business Address (Spans full width across both columns) */}
              <div className="adm-field adm-field-col-span-2">
                <label className="adm-label">
                  Business / Outlet Address <span className="req">*</span>
                </label>
                <input
                  type="text"
                  required
                  name="new_owner_address"
                  id="new_owner_address"
                  autoComplete="off"
                  className="adm-input"
                  placeholder="e.g. 12, Main Road, Salt Lake, Kolkata, WB"
                  value={newOwnerForm.address}
                  onChange={(e) => {
                    setNewOwnerForm({ ...newOwnerForm, address: e.target.value });
                    if (addOwnerError) setAddOwnerError("");
                  }}
                />
              </div>
            </div>

            {/* Email Invite Note */}
            <div
              className="adm-security-card"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "12px 14px",
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--adm-accent)", flexShrink: 0 }}>
                <rect width="20" height="16" x="2" y="4" rx="2" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
              <span style={{ fontSize: "12px", color: "var(--adm-text-muted)", lineHeight: "1.4" }}>
                An invitation email with a <strong>Set Your Password</strong> link will be sent automatically to the owner&apos;s email address.
              </span>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="adm-modal-footer">
            <button
              type="button"
              className="adm-btn adm-btn-secondary"
              onClick={() => setAddOwnerModalOpen(false)}
              disabled={isAddingOwner}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="adm-btn adm-btn-primary"
              disabled={!canSubmit}
            >
              {isAddingOwner ? "Registering on Server..." : "Register Owner"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

