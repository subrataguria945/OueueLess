import { useState, useRef, useEffect } from "react";
import { NavLink, useNavigate, useLocation } from "react-router";
import { useOwner } from "./useOwner";
import { NotificationBell } from "../components/NotificationBell";
import "../admin/admin.css";
import "./owner.css";

export function OwnerLayout({ children }) {
  const {
    theme,
    toggleTheme,
    sidebarOpen,
    setSidebarOpen,
    ownerProfile,
    handleLogout,
    dashboardToast,
  } = useOwner();

  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const profileMenuRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!profileDropdownOpen) return;
    const handleOutside = (e) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setProfileDropdownOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === "Escape") setProfileDropdownOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [profileDropdownOpen]);

  const navItems = [
    {
      group: "OVERVIEW",
      items: [
        {
          to: "/owner/dashboard",
          label: "Dashboard",
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect width="7" height="9" x="3" y="3" rx="1" />
              <rect width="7" height="5" x="14" y="3" rx="1" />
              <rect width="7" height="9" x="14" y="12" rx="1" />
              <rect width="7" height="5" x="3" y="16" rx="1" />
            </svg>
          ),
        },
      ],
    },
    {
      group: "OPERATIONS",
      items: [
        {
          to: "/owner/shops",
          label: "My Shops",
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7" />
              <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
              <path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4" />
              <path d="M2 7h20" />
            </svg>
          ),
        },
        {
          to: "/owner/queue",
          label: "Live Queue",
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
              <path d="M13 5v2" />
              <path d="M13 17v2" />
              <path d="M13 11v2" />
            </svg>
          ),
        },
        {
          to: "/owner/payments",
          label: "Payments",
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect width="20" height="14" x="2" y="5" rx="2" />
              <line x1="2" x2="22" y1="10" y2="10" />
            </svg>
          ),
        },
        {
          to: "/owner/staff",
          label: "Staff",
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          ),
        },
      ],
    },
    {
      group: "ACCOUNT",
      items: [
        {
          to: "/owner/profile",
          label: "Owner Profile",
          icon: (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          ),
        },
      ],
    },
  ];

  const getBreadcrumbLabel = () => {
    const clean = location.pathname.replace(/^\/owner\/?/, "");
    if (!clean || clean === "dashboard") return "Dashboard";
    if (clean === "shops") return "My Shops";
    if (clean === "shops/new") return "Add New Shop";
    if (/^shops\/[^/]+\/edit$/.test(clean)) return "Edit Shop";
    if (clean.startsWith("shops/")) return "Shop Details";
    if (clean === "queue") return "Live Queue";
    if (clean === "payments") return "Payments";
    if (clean === "staff") return "Staff";
    if (clean === "profile") return "Owner Profile";
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  };

  return (
    <div className={`adm-root ${theme === "dark" ? "adm-theme-dark" : "adm-theme-light"}`}>
      {sidebarOpen && (
        <div
          className="adm-mobile-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`adm-sidebar ${sidebarOpen ? "open" : "collapsed"}`}>
        <div className="adm-sidebar-header">
          <div className="adm-brand" onClick={() => navigate("/owner/dashboard")}>
            <div className="adm-brand-logo">Q</div>
            <div className="adm-brand-text">
              <span className="adm-brand-title">QueueLess</span>
              <span className="adm-brand-badge">OWNER</span>
            </div>
          </div>
          <button
            type="button"
            className="adm-sidebar-toggle"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title="Toggle sidebar"
          >
            ❮
          </button>
        </div>

        <nav className="adm-sidebar-nav">
          {navItems.map((group) => (
            <div key={group.group} className="adm-nav-group">
              <div className="adm-nav-group-title">{group.group}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => `adm-nav-link ${isActive ? "active" : ""}`}
                  onClick={() => {
                    if (window.innerWidth <= 1024) setSidebarOpen(false);
                  }}
                >
                  <span className="adm-nav-icon">{item.icon}</span>
                  <span className="adm-nav-text">{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="adm-sidebar-footer">
          <div
            className="adm-sidebar-profile"
            onClick={() => navigate("/owner/profile")}
            title="Owner Profile"
          >
            <div className="adm-avatar-small">
              {ownerProfile.avatarImg ? (
                <img src={ownerProfile.avatarImg} alt={ownerProfile.name} />
              ) : (
                String(ownerProfile.name || "O").charAt(0).toUpperCase()
              )}
            </div>
            <div className="adm-sidebar-profile-info">
              <div className="adm-sidebar-profile-name">{ownerProfile.name}</div>
              <div className="adm-sidebar-profile-role">{ownerProfile.role}</div>
            </div>
          </div>
          <button
            type="button"
            className="adm-logout-btn"
            onClick={handleLogout}
            title="Sign out"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </button>
        </div>
      </aside>

      <div className="adm-main-wrap">
        <header className="adm-topbar">
          <div className="adm-topbar-left">
            <button
              type="button"
              className="adm-mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <div className="adm-breadcrumb">
              <span className="adm-breadcrumb-root">Owner</span>
              <span className="adm-breadcrumb-sep">/</span>
              <span className="adm-breadcrumb-curr">{getBreadcrumbLabel()}</span>
            </div>
          </div>

          <div className="adm-topbar-right">
            <NotificationBell />
            <button
              type="button"
              className="adm-icon-btn"
              onClick={toggleTheme}
              title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              aria-label="Toggle theme mode"
            >
              {theme === "dark" ? (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2" />
                  <path d="M12 20v2" />
                  <path d="m4.93 4.93 1.41 1.41" />
                  <path d="m17.66 17.66 1.41 1.41" />
                  <path d="M2 12h2" />
                  <path d="M20 12h2" />
                  <path d="m6.34 17.66-1.41 1.41" />
                  <path d="m19.07 4.93-1.41 1.41" />
                </svg>
              ) : (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              )}
            </button>

            <div className="adm-profile-menu-wrap" ref={profileMenuRef}>
              <button
                type="button"
                className={`adm-profile-trigger ${profileDropdownOpen ? "active" : ""}`}
                onClick={() => setProfileDropdownOpen((prev) => !prev)}
                aria-expanded={profileDropdownOpen}
              >
                <div className="adm-avatar-small">
                  {ownerProfile.avatarImg ? (
                    <img src={ownerProfile.avatarImg} alt={ownerProfile.name} />
                  ) : (
                    String(ownerProfile.name || "O").charAt(0).toUpperCase()
                  )}
                </div>
                <span className="adm-profile-trigger-name">{ownerProfile.name}</span>
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{
                    transition: "transform 0.2s ease",
                    transform: profileDropdownOpen ? "rotate(180deg)" : "rotate(0deg)",
                    color: "var(--adm-text-muted)",
                    flexShrink: 0,
                  }}
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {profileDropdownOpen && (
                <div
                  className="adm-dropdown-menu"
                  onClick={() => setProfileDropdownOpen(false)}
                >
                  <div className="adm-dropdown-header">
                    <div className="adm-font-semibold">{ownerProfile.name}</div>
                    <div className="adm-text-muted" style={{ fontSize: "12px" }}>
                      {ownerProfile.email || "Owner Account"}
                    </div>
                  </div>
                  <div className="adm-dropdown-divider" />
                  <button
                    type="button"
                    className="adm-dropdown-item"
                    onClick={() => navigate("/owner/profile")}
                  >
                    <span>👤</span>
                    <span>Profile &amp; Settings</span>
                  </button>
                  <button
                    type="button"
                    className="adm-dropdown-item"
                    onClick={() => navigate("/owner/shops")}
                  >
                    <span>🏪</span>
                    <span>Manage Shops</span>
                  </button>
                  <div className="adm-dropdown-divider" />
                  <button
                    type="button"
                    className="adm-dropdown-item adm-dropdown-danger"
                    onClick={handleLogout}
                  >
                    <span>🚪</span>
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="adm-page-container">{children}</main>
      </div>

      {dashboardToast && (
        <div className={`adm-toast ${dashboardToast.type === "error" ? "error" : "success"}`}>
          <span className="adm-toast-icon">
            {dashboardToast.type === "error" ? "⚠️" : "✓"}
          </span>
          <span className="adm-toast-text">{dashboardToast.message}</span>
        </div>
      )}
    </div>
  );
}
