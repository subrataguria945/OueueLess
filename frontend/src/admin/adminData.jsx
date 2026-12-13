// Admin Data & API Configuration
export const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_BACKEND_URL ||
  "https://queueless-backend-b2qh.onrender.com";

// Owners APIs (FastAPI /admin/owners & /owners/shops)
export const OWNERS_API_URL =
  import.meta.env.VITE_OWNERS_API_URL || `${API_BASE_URL}/admin/owners`;

export const ADD_OWNER_API_URL =
  import.meta.env.VITE_ADD_OWNER_API_URL || `${API_BASE_URL}/admin/owners`;

export const OWNER_STATUS_API_URL =
  import.meta.env.VITE_OWNER_STATUS_API_URL || `${API_BASE_URL}/admin/owners`;

export const OWNER_UPDATE_API_URL =
  import.meta.env.VITE_OWNER_UPDATE_API_URL || `${API_BASE_URL}/admin/owners`;

export const OWNER_DELETE_API_URL =
  import.meta.env.VITE_OWNER_DELETE_API_URL || `${API_BASE_URL}/admin/owners`;

// Users APIs (FastAPI /admin/users & /users/me)
export const ALL_USERS_API_URL =
  import.meta.env.VITE_ALL_USERS_API_URL || `${API_BASE_URL}/admin/users`;

export const USER_UPDATE_API_URL =
  import.meta.env.VITE_USER_UPDATE_API_URL || `${API_BASE_URL}/admin/users`;

export const USER_STATUS_API_URL =
  import.meta.env.VITE_USER_STATUS_API_URL || `${API_BASE_URL}/admin/users`;

export const ADMIN_PROFILE_UPDATE_API_URL =
  import.meta.env.VITE_ADMIN_PROFILE_UPDATE_API_URL || `${API_BASE_URL}/users/me`;

// Shops APIs (FastAPI /admin/shops & /shops)
export const ALL_SHOPS_API_URL =
  import.meta.env.VITE_SHOPS_API_URL || `${API_BASE_URL}/admin/shops`;

export const SHOP_CREATE_API_URL =
  import.meta.env.VITE_SHOP_CREATE_API_URL || `${API_BASE_URL}/shops`;

export const SHOP_UPDATE_API_URL =
  import.meta.env.VITE_SHOP_UPDATE_API_URL || `${API_BASE_URL}/shops`;

export const SHOP_DELETE_API_URL =
  import.meta.env.VITE_SHOP_DELETE_API_URL || `${API_BASE_URL}/shops`;

export const SHOP_STATUS_API_URL =
  import.meta.env.VITE_SHOP_STATUS_API_URL || `${API_BASE_URL}/shops`;

export const OWNER_SHOPS_API_URL =
  import.meta.env.VITE_OWNER_SHOPS_API_URL || `${API_BASE_URL}/owners/shops`;

// Dashboard Telemetry (FastAPI /admin/stats)
export const DASHBOARD_STATS_API_URL =
  import.meta.env.VITE_DASHBOARD_STATS_API_URL || `${API_BASE_URL}/admin/stats`;

export const STAT_METRICS = [];

export const TOP_SHOPS = [];

export const REVENUE_BARS = [];

export const ALL_SHOPS_DATA = [];

export const SUBSCRIPTION_PLANS = [
  {
    id: "starter",
    name: "Starter Tier",
    tagline: "Essential queue management for single standalone shops & clinics.",
    monthlyPrice: 999,
    annualPrice: 799,
    annualTotal: 9588,
    currency: "₹",
    subscribersCount: 0,
    popular: false,
    colorScheme: "blue",
    icon: "🚀",
    features: [
      { text: "1 Registered Shop Queue Location", included: true },
      { text: "Up to 150 Daily Queue Tokens", included: true },
      { text: "Live Public Display Screen URL", included: true },
      { text: "Automated SMS Token Alerts", included: true },
      { text: "Basic Daily Queue Analytics", included: true },
      { text: "Custom Shop Branding & Logo", included: false },
      { text: "WhatsApp Instant Alerts", included: false },
      { text: "Multi-Staff Counter Calling", included: false },
    ],
  },
  {
    id: "growth",
    name: "Pro Growth Plan",
    tagline: "High-volume queues with multi-counter staff & WhatsApp automation.",
    monthlyPrice: 2499,
    annualPrice: 1999,
    annualTotal: 23988,
    currency: "₹",
    subscribersCount: 0,
    popular: true,
    colorScheme: "purple",
    icon: "⚡",
    features: [
      { text: "Up to 5 Store / Branch Locations", included: true },
      { text: "Unlimited Daily Queue Tokens", included: true },
      { text: "Automated SMS & WhatsApp Alerts", included: true },
      { text: "QR Code Instant Visitor Check-in", included: true },
      { text: "Multi-Counter Calling Staff Seats (5)", included: true },
      { text: "Detailed Analytics & PDF/Excel Export", included: true },
      { text: "Priority 24/7 WhatsApp SLA Support", included: true },
      { text: "Dedicated Queue Kiosk Hardware Support", included: false },
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise Multi-Chain",
    tagline: "Custom infrastructure for hospital networks, franchises & shopping chains.",
    monthlyPrice: 4999,
    annualPrice: 3999,
    annualTotal: 47988,
    currency: "₹",
    subscribersCount: 0,
    popular: false,
    colorScheme: "emerald",
    icon: "👑",
    features: [
      { text: "Unlimited Shop Branches & Outlets", included: true },
      { text: "Custom White-Label Domain & Branding", included: true },
      { text: "Dedicated Kiosk Tablet App Support", included: true },
      { text: "Unlimited Staff Counter Accounts", included: true },
      { text: "Multi-Display Voice Audio Announcements", included: true },
      { text: "Custom Webhook & CRM Integration", included: true },
      { text: "Dedicated Account Manager & 99.9% SLA", included: true },
      { text: "Role-Based Security & Audit Logs", included: true },
    ],
  },
];

export const DEFAULT_SUBSCRIBERS_DATA = [];

export const TRANSACTIONS_DATA = [];

export const TIMELINE_ACTIVITIES = [];

export function mapApiOwnerToDashboard(apiOwner) {
  const id = Number(apiOwner.owner_id ?? apiOwner.id ?? 0);
  const name = (apiOwner.full_name || apiOwner.name || "").trim() || "Owner";
  const initial = name ? name.charAt(0).toUpperCase() : "O";
  const avatarImg = apiOwner.profile_image || apiOwner.avatarImg || null;
  const email = apiOwner.email || "";
  const phone = apiOwner.phone || "N/A";
  const address = apiOwner.address || "N/A";
  const shops = Number(
    apiOwner.shop_count ??
    (Array.isArray(apiOwner.shops) ? apiOwner.shops.length : apiOwner.shops) ??
    (Array.isArray(apiOwner.shop_details) ? apiOwner.shop_details.length : 0) ??
    0
  );
  const maxShops =
    apiOwner.max_shop_count !== undefined && apiOwner.max_shop_count !== null
      ? Number(apiOwner.max_shop_count)
      : 0;
  const isActive =
    apiOwner.account_status !== undefined
      ? Boolean(apiOwner.account_status)
      : apiOwner.status === "Active";
  const status = isActive ? "Active" : "Suspended";

  let joinedOn = "Recently";
  if (apiOwner.joined_date || apiOwner.joinedOn) {
    try {
      const d = new Date(apiOwner.joined_date || apiOwner.joinedOn);
      if (!isNaN(d.getTime())) {
        joinedOn = d.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        });
      }
    } catch {}
  }

  let parsedShopDetails = [];
  if (Array.isArray(apiOwner.shops) && apiOwner.shops.length > 0) {
    parsedShopDetails = apiOwner.shops;
  } else if (apiOwner.shop_details) {
    try {
      if (
        typeof apiOwner.shop_details === "string" &&
        (apiOwner.shop_details.startsWith("[") || apiOwner.shop_details.startsWith("{"))
      ) {
        parsedShopDetails = JSON.parse(apiOwner.shop_details);
      } else if (Array.isArray(apiOwner.shop_details)) {
        parsedShopDetails = apiOwner.shop_details;
      }
    } catch {}
  }

  return {
    id,
    userId: Number(apiOwner.user_id ?? apiOwner.userid ?? 0) || null,
    ownerCode: `OWN-${String(id).padStart(4, "0")}`,
    name,
    initial,
    avatarImg,
    email,
    phone,
    address,
    shops,
    maxShops,
    status,
    joinedOn,
    plan: "",
    city: address && address !== "N/A" ? address : "—",
    kycStatus: "KYC Verified",
    billingCycle: "Standard",
    totalTokens: shops,
    monthlyRevenue: "₹ 0",
    lastActive: "Today",
    notes: "",
    shopDetails: apiOwner.shop_details,
    parsedShopDetails,
  };
}

export function isDemoOwner(owner) {
  if (!owner) return false;
  const email = String(owner.email || owner.ownerEmail || "").toLowerCase().trim();
  const name = String(owner.name || owner.full_name || owner.fullname || owner.owner || owner.ownerName || "").toLowerCase().trim();

  return (
    email.endsWith("@example.com") ||
    email.includes("example.com") ||
    email.includes("demo@") ||
    email.includes("test@") ||
    email === "rahul.owner@example.com" ||
    name === "demo owner" ||
    name === "test owner" ||
    name.includes("demo owner") ||
    name.includes("test owner")
  );
}

export function isDemoToken(t) {
  if (!t) return false;
  const c = String(t.customer || t.name || "").toLowerCase().trim();
  const s = String(t.shop || "").toLowerCase().trim();
  const phone = String(t.phone || "").replace(/\D/g, "");
  return (
    c.includes("aditi sharma") ||
    c.includes("bikram roy") ||
    c.includes("pooja banerjee") ||
    c.includes("rahul mukherjee") ||
    c.includes("alok verma") ||
    c.includes("suman sengupta") ||
    c.includes("kavita sen") ||
    c.includes("rohan verma") ||
    c.includes("deepak mehta") ||
    c.includes("debasis das") ||
    c.includes("sunita das") ||
    c.includes("demo") ||
    c.includes("test") ||
    s === "coffee hub" ||
    s === "tasty bites" ||
    s === "quick care clinic" ||
    phone === "9876543210" ||
    phone.startsWith("98765432")
  );
}

export function getRoleBadgeClass(role) {
  const r = (role || "").toLowerCase().trim();
  if (r.includes("admin")) return "adm-badge-role-admin";
  if (r.includes("owner")) return "adm-badge-role-owner";
  return "adm-badge-role-user";
}

export function isRegularUser(user, ownersList = []) {
  if (!user) return false;

  const email = String(user.email || "").toLowerCase().trim();
  const name = String(user.name || user.full_name || user.fullname || "").toLowerCase().trim();
  const r = String(user.role || "").toLowerCase().trim();
  const rawRole =
    user.user_role !== undefined
      ? user.user_role
      : user.rawUser?.user_role !== undefined
      ? user.rawUser.user_role
      : user.role_id;
  const roleNum = Number(rawRole);

  // 1. Exclude Admin (dynamic: role 1, admin role string, or matching authenticated admin account)
  let currentAdminEmail = "";
  let currentAdminId = 0;
  try {
    const logged = JSON.parse(localStorage.getItem("user") || "{}");
    currentAdminEmail = String(logged.email || "").toLowerCase().trim();
    currentAdminId = Number(logged.user_id ?? logged.userid ?? logged.id ?? 0);
  } catch (_) {}

  if (
    roleNum === 1 ||
    r.includes("admin") ||
    (currentAdminId > 0 && Number(user.id || user.user_id) === currentAdminId) ||
    (currentAdminEmail && email && email === currentAdminEmail)
  ) {
    return false;
  }

  // 2. Exclude Shop Owner by role / email
  if (
    roleNum === 3 ||
    r === "owner" ||
    r === "shop owner" ||
    email.includes(".owner@")
  ) {
    return false;
  }

  // 3. Exclude if present in registered owners list
  let owners = Array.isArray(ownersList) && ownersList.length > 0 ? ownersList : [];
  if (owners.length === 0) {
    try {
      const saved = localStorage.getItem("ql_admin_owners_list");
      if (saved) owners = JSON.parse(saved) || [];
    } catch (_) {}
  }

  if (owners.length > 0) {
    const isOwner = owners.some((o) => {
      const oEmail = String(o.email || "").toLowerCase().trim();
      const oPhone = String(o.phone || "").replace(/\D/g, "");
      const uPhone = String(user.phone || "").replace(/\D/g, "");
      const oId = Number(o.id || o.owner_id);
      const uId = Number(user.id || user.user_id);

      return (
        (oEmail && email && oEmail === email) ||
        (oPhone && uPhone && oPhone.length >= 10 && oPhone === uPhone) ||
        (oId > 0 && uId > 0 && oId === uId && o.name?.toLowerCase() === name)
      );
    });

    if (isOwner) return false;
  }

  return true;
}

export function mapApiUserToDashboard(apiUser) {
  const id = Number(apiUser.user_id ?? apiUser.userid ?? apiUser.id ?? 0);
  const name = (apiUser.full_name || apiUser.fullname || apiUser.name || "").trim() || "User";
  const initial = name ? name.charAt(0).toUpperCase() : "U";
  const avatarImg = apiUser.profile_image || apiUser.profileimage || apiUser.avatarImg || null;
  const email = (apiUser.email || "").trim().toLowerCase();
  const phone = apiUser.phone || "N/A";
  const address = apiUser.address || "N/A";

  // Determine user role (1 = Admin, 3 = Shop Owner, 2 = Customer/User)
  let role = "User";
  const rawRole = apiUser.user_role !== undefined ? apiUser.user_role : apiUser.role_id;
  const roleNum = Number(rawRole);
  const roleStr = String(apiUser.role || apiUser.role_name || "").toLowerCase().trim();

  // Check if this user is in cached owners list
  let isOwnerFromList = false;
  try {
    const savedOwners = JSON.parse(localStorage.getItem("ql_admin_owners_list") || "[]");
    if (Array.isArray(savedOwners)) {
      isOwnerFromList = savedOwners.some(
        (o) => o.email && email && o.email.toLowerCase().trim() === email
      );
    }
  } catch (_) {}

  let currentAdminEmail = "";
  let currentAdminId = 0;
  try {
    const logged = JSON.parse(localStorage.getItem("user") || "{}");
    currentAdminEmail = String(logged.email || "").toLowerCase().trim();
    currentAdminId = Number(logged.user_id ?? logged.userid ?? logged.id ?? 0);
  } catch (_) {}

  if (
    roleNum === 1 ||
    roleStr.includes("admin") ||
    (currentAdminId > 0 && id === currentAdminId) ||
    (currentAdminEmail && email && email === currentAdminEmail)
  ) {
    role = "Admin";
  } else if (
    roleNum === 3 ||
    roleStr === "owner" ||
    roleStr === "shop owner" ||
    email.includes(".owner@") ||
    isOwnerFromList
  ) {
    role = "Owner";
  } else if (roleNum === 2 || roleStr === "user" || roleStr === "customer") {
    role = "User";
  } else if (apiUser.role && typeof apiUser.role === "string" && apiUser.role.trim()) {
    role = apiUser.role.trim();
  }
  const isActive =
    apiUser.account_status !== undefined
      ? Boolean(apiUser.account_status)
      : apiUser.status !== undefined
      ? (typeof apiUser.status === "boolean" ? apiUser.status : apiUser.status === "Active")
      : true;
  const status = isActive ? "Active" : "Suspended";

  let joinedOn = "Recently";
  if (apiUser.joined_date || apiUser.createdat || apiUser.joinedOn) {
    try {
      const d = new Date(apiUser.joined_date || apiUser.createdat || apiUser.joinedOn);
      if (!isNaN(d.getTime())) {
        joinedOn = d.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        });
      }
    } catch {}
  }

  const token = `USR-${String(id).padStart(4, "0")}`;

  return {
    id,
    token,
    name,
    initial,
    avatarImg,
    email,
    phone,
    address,
    city: address,
    role,
    shop: "General Queue",
    counter: "General Desk",
    serviceType: apiUser.email_verified || apiUser.isemailverified ? "Verified Member" : "Registered User",
    position: 0,
    approxWait: status === "Active" ? "Active Now" : "Inactive",
    status,
    bookedAt: joinedOn,
    joinedOn,
    joinedVia: "QueueLess Portal",
    notes: `Registered user in QueueLess database.`,
    emailVerified: Boolean(apiUser.email_verified || apiUser.isemailverified),
    rawUser: apiUser,
  };
}

export function getOwnerPasswordStrength(pwd) {
  if (!pwd) return 0;
  let score = 0;
  if (pwd.length >= 8) score++;
  if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score++;
  if (/\d/.test(pwd)) score++;
  if (/[^a-zA-Z0-9]/.test(pwd)) score++;
  return score;
}

