import { useState, useEffect, useRef } from "react";
import "./Login.css";
import { ForgotPasswordModal } from "./ForgotPasswordModal";
import { EmailOtpModal } from "./EmailOtpModal";
import { initiateSignup, verifySignupOtp } from "./authApi";
import { triggerGoogleSignIn } from "./googleAuth";
import { checkIsAdmin, checkIsOwner, checkIsStaff, decodeJwt, formatName } from "./authRole";
import { authFetch, clearTokens, clearCustomerSession, formatApiError, resolveBackendUrl, safeStoreUserRecord } from "./apiClient";
import { fetchCustomerShops } from "./shopUtils";
import { fetchCustomerBookingsFromApi, fetchCustomerProfileFromApi } from "./customer/customerApi";
import {
  isPushSupported,
  subscribeToPushNotifications,
} from "./pushNotifications";
import { QueueLessLoader } from "./components/QueueLessLoader";

const API_BASE = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_BACKEND_URL ||
  "https://queueless-backend-b2qh.onrender.com"
).replace(/\/+$/, "");

const LOGIN_API_URL =
  import.meta.env.VITE_LOGIN_API_URL ||
  `${API_BASE}/auth/login`;

const FORGOT_PASSWORD_API_URL =
  import.meta.env.VITE_FORGOT_PASSWORD_API_URL ||
  `${API_BASE}/auth/password/forgot`;

export function Login({
  initialMode = "login",
  initialForgotOpen = false,
  onSwitchToRegister,
  onSwitchToLogin,
  onSwitchToForgot,
}) {
  const [mode, setMode] = useState(initialMode === "forgot" ? "login" : initialMode);
  // Only open reset modal if a reset token is present in the URL
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(() => {
    if (typeof window !== "undefined") {
      const search = new URLSearchParams(window.location.search);
      return Boolean(search.get("token") || search.get("reset_token"));
    }
    return false;
  });

  /* ── Login Form State ──────────────────────────────── */
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [allowLoginAutofill, setAllowLoginAutofill] = useState(false);
  const [recentLoginEmails, setRecentLoginEmails] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("ql_recent_login_emails") || "[]");
      return Array.isArray(saved) ? saved.filter((item) => typeof item === "string" && item.includes("@")) : [];
    } catch {
      return [];
    }
  });
  const [showEmailSuggestions, setShowEmailSuggestions] = useState(false);
  const emailSuggestWrapRef = useRef(null);
  const [isLoginLoading, setIsLoginLoading] = useState(false);
  const [preloadStatus, setPreloadStatus] = useState("");
  const [isForgotLoading, setIsForgotLoading] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [loginSuccess, setLoginSuccess] = useState("");
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const forgotTimerRef = useRef(null);

  // Silently wake up Render backend while user is on the Login screen
  useEffect(() => {
    fetch(resolveBackendUrl(`${API_BASE}/`), { method: "GET" }).catch(() => {});
  }, []);

  /* ── Register Form State ───────────────────────────── */
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
  const [regError, setRegError] = useState("");
  const [regSuccess, setRegSuccess] = useState("");
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
  const [signupToken, setSignupToken] = useState("");
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [sendingError, setSendingError] = useState("");
  const pendingInitiateRef = useRef(null);

  /* ── Password Strength & Match Calculations ─────────── */
  const hasMinLength = regPassword.length >= 8;
  const hasUppercase = /[A-Z]/.test(regPassword);
  const hasNumber = /[0-9]/.test(regPassword);
  const hasSpecial = /[^A-Za-z0-9]/.test(regPassword);

  const strengthScore = [hasMinLength, hasUppercase, hasNumber, hasSpecial].filter(Boolean).length;
  const strengthInfo = (() => {
    if (!regPassword) return { label: "", color: "#e2e8f0" };
    if (strengthScore <= 1) return { label: "Weak", color: "#ef4444" };
    if (strengthScore === 2) return { label: "Fair", color: "#f97316" };
    if (strengthScore === 3) return { label: "Good", color: "#eab308" };
    return { label: "Strong", color: "#10b981" };
  })();

  const isPasswordMatched =
    regConfirmPassword.length > 0 && regPassword === regConfirmPassword;
  const isPasswordMismatch =
    regConfirmPassword.length > 0 && regPassword !== regConfirmPassword;

  const showTemporaryError = (msg, duration = 4000) => {
    if (forgotTimerRef.current) clearTimeout(forgotTimerRef.current);
    setLoginError(msg);
    forgotTimerRef.current = setTimeout(() => {
      setLoginError("");
    }, duration);
  };

  const showTemporarySuccess = (msg, duration = 5000) => {
    if (forgotTimerRef.current) clearTimeout(forgotTimerRef.current);
    setLoginSuccess(msg);
    forgotTimerRef.current = setTimeout(() => {
      setLoginSuccess("");
    }, duration);
  };

  useEffect(() => {
    if (!showEmailSuggestions) return;
    const handleOutside = (e) => {
      if (emailSuggestWrapRef.current && !emailSuggestWrapRef.current.contains(e.target)) {
        setShowEmailSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showEmailSuggestions]);

  useEffect(() => {
    return () => {
      if (forgotTimerRef.current) clearTimeout(forgotTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (initialMode === "forgot") {
      setMode("login");
    } else if (initialMode) {
      setMode(initialMode);
    }
  }, [initialMode]);

  // Check URL token for password reset
  useEffect(() => {
    if (typeof window !== "undefined") {
      const search = new URLSearchParams(window.location.search);
      const urlToken = search.get("token") || search.get("reset_token") || "";
      if (urlToken) {
        setIsForgotModalOpen(true);
      }
    }
  }, [initialForgotOpen]);

  useEffect(() => {
    if (mode === "register") {
      document.title = "Create an Account — QueueLess";
    } else {
      document.title = "Sign In — QueueLess Smart Queue Management";
    }
  }, [mode]);

  /* ── Mode Switching ───────────────────────────────── */
  const handleSwitchToRegister = () => {
    setMode("register");
    setRegError("");
    setRegSuccess("");
    window.history.replaceState(null, "", "/register");
    if (onSwitchToRegister) onSwitchToRegister();
  };

  const handleSwitchToLogin = () => {
    setMode("login");
    setAllowLoginAutofill(false);
    setLoginError("");
    window.history.replaceState(null, "", "/login");
    if (onSwitchToLogin) onSwitchToLogin();
  };

  const handleSwitchToForgot = async () => {
    const cleanEmail = (loginEmail || "").trim().toLowerCase();

    if (!cleanEmail) {
      showTemporaryError(
        "Please enter your email above to receive a password reset link.",
        4500
      );
      const emailInput = document.getElementById("ql-input-email");
      if (emailInput) {
        emailInput.focus();
        emailInput.style.outline = "2px solid #ef4444";
        setTimeout(() => {
          if (emailInput) emailInput.style.outline = "none";
        }, 1800);
      }
      return;
    }

    if (!cleanEmail.includes("@") || !cleanEmail.includes(".")) {
      showTemporaryError("Please enter a valid email address.", 3500);
      const emailInput = document.getElementById("ql-input-email");
      if (emailInput) emailInput.focus();
      return;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      showTemporaryError(
        "No internet connection. Please check your network and try again.",
        4000
      );
      return;
    }

    setLoginError("");
    setLoginSuccess("");
    setIsForgotLoading(true);

    try {
      const response = await fetch(resolveBackendUrl(FORGOT_PASSWORD_API_URL), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail }),
      });

      const data = await response.json().catch(() => ({}));
      setIsForgotLoading(false);

      if (!response.ok || data?.status === "failed" || data?.status === "error") {
        const rawErr =
          (Array.isArray(data?.detail)
            ? data.detail.map((d) => d.msg).join(", ")
            : data?.detail) ||
          data?.message ||
          data?.error ||
          "";

        const isOfflineOrProxyError =
          (typeof navigator !== "undefined" && navigator.onLine === false) ||
          response.status === 0 ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504 ||
          (response.status >= 500 && !rawErr);

        let errorMsg = rawErr;
        const lower = String(rawErr).toLowerCase();
        if (isOfflineOrProxyError) {
          errorMsg =
            typeof navigator !== "undefined" && navigator.onLine === false
              ? "No internet connection. Please check your network and try again."
              : "Unable to reach the server. Please check your internet connection.";
        } else if (
          lower.includes("not found") ||
          lower.includes("does not exist") ||
          response.status === 404
        ) {
          errorMsg = `No account found with "${cleanEmail}". Please check your email spelling.`;
        } else if (!rawErr) {
          errorMsg = "Account not found or failed to send reset link.";
        }

        showTemporaryError(errorMsg, 5000);
        return;
      }

      showTemporarySuccess(
        data?.message ||
          `Password reset link sent to ${cleanEmail}! Please check your email inbox.`,
        8000
      );
      if (onSwitchToForgot) onSwitchToForgot(cleanEmail);
    } catch {
      setIsForgotLoading(false);
      showTemporaryError(
        typeof navigator !== "undefined" && navigator.onLine === false
          ? "No internet connection. Please check your network and try again."
          : "Unable to reach the server. Please check your internet connection.",
        3500
      );
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("session_expired") === "true") {
      showTemporaryError("Your session has expired. Please sign in again.");
      return;
    }
    if (params.get("logout") === "true") {
      localStorage.removeItem("token");
      localStorage.removeItem("ql_admin_token");
      localStorage.removeItem("refresh_token");
      localStorage.removeItem("user");
      localStorage.removeItem("role");
      sessionStorage.clear();
      return;
    }
    const existingToken =
      localStorage.getItem("token") ||
      localStorage.getItem("ql_admin_token") ||
      sessionStorage.getItem("token");

    if (existingToken && window.location.pathname === "/login") {
      let storedUser = null;
      try {
        storedUser = JSON.parse(localStorage.getItem("user") || sessionStorage.getItem("user") || "null");
      } catch {}
      const storedRole = localStorage.getItem("role") || sessionStorage.getItem("role") || storedUser?.role;

      if (storedUser) {
        if (checkIsAdmin({ user: storedUser, role: storedRole, token: existingToken, email: storedUser?.email })) {
          window.location.href = "/admin";
        } else if (checkIsOwner({ user: storedUser, role: storedRole, token: existingToken, email: storedUser?.email })) {
          window.location.href = "/owner";
        } else {
          try {
            sessionStorage.setItem("ql_intro_shown", "1");
          } catch {
            // Ignore storage errors
          }
          window.location.href = "/";
        }
      }
    }
  }, []);

  /* ── Google Sign-In ────────────────────────────────── */
  const handleGoogleSuccess = (user, token, isNew, message) => {
    setIsGoogleLoading(false);

    // Block Shop Owner accounts
    const isOwner = checkIsOwner({
      user,
      token,
      user_role: user?.user_role,
      role: user?.role,
      email: user?.email,
    });

    if (isOwner) {
      if (token) {
        localStorage.setItem("token", token);
        sessionStorage.setItem("token", token);
        if (user?.refresh_token) {
          localStorage.setItem("refresh_token", user.refresh_token);
          sessionStorage.setItem("refresh_token", user.refresh_token);
        }
      }
      const ownerUser = user || {
        email: user?.email || "owner@queueless.com",
        name: user?.name || "Shop Owner",
        role: "OWNER",
        user_role: 3,
      };
      localStorage.setItem("user", JSON.stringify(ownerUser));
      localStorage.setItem("role", "OWNER");
      setLoginSuccess(message || "Shop Owner login successful! Redirecting to dashboard...");
      setTimeout(() => {
        window.location.href = "/owner";
      }, 700);
      return;
    }

    const isAdmin = checkIsAdmin({
      user,
      token,
      user_role: user?.user_role,
      role: user?.role,
      email: user?.email,
    });

    if (!isAdmin) {
      clearCustomerSession();
      if (token) {
        localStorage.setItem("token", token);
        sessionStorage.setItem("token", token);
        if (user?.refresh_token) {
          localStorage.setItem("refresh_token", user.refresh_token);
          sessionStorage.setItem("refresh_token", user.refresh_token);
        }
      }
      const customerUser = user || {
        email: user?.email || "customer@queueless.com",
        name: user?.name || "Customer",
        role: "CUSTOMER",
        user_role: 2,
      };
      localStorage.setItem("user", JSON.stringify(customerUser));
      localStorage.setItem("role", "CUSTOMER");
      setLoginSuccess(message || "Customer login successful! Redirecting to home...");
      setTimeout(() => {
        window.location.href = "/";
      }, 700);
      return;
    }

    if (token) {
      localStorage.setItem("token", token);
      localStorage.setItem("ql_admin_token", token);
      sessionStorage.setItem("token", token);
      if (user?.refresh_token) {
        localStorage.setItem("refresh_token", user.refresh_token);
        sessionStorage.setItem("refresh_token", user.refresh_token);
      }
    }
    if (user) {
      localStorage.setItem("user", JSON.stringify(user));
      localStorage.setItem("role", "ADMIN");
    }
    setLoginSuccess(message || "Signed in as Administrator! Redirecting...");
    setTimeout(() => {
      window.location.href = "/admin";
    }, 800);
  };

  const handleGoogleError = (errorMsg) => {
    setIsGoogleLoading(false);
    showTemporaryError(errorMsg || "Google sign-in failed. Please try again.");
  };

  const handleGoogleClick = () => {
    setLoginError("");
    setLoginSuccess("");
    setIsGoogleLoading(true);

    triggerGoogleSignIn({
      onSuccess: handleGoogleSuccess,
      onError: handleGoogleError,
      onClose: () => setIsGoogleLoading(false),
    });
  };

  // ── TEMP DEMO LOGIN (DELETE AFTER TESTING) ─────────────────────────
  const DEMO_LOGIN_ACCOUNTS = {
    owner: { email: "rajesh.owner@example.com", password: "Owner@1234" },
    staff: { email: "ananya.staff@example.com", password: "Staff@1234" },
    customer: { email: "creaze65@gmail.com", password: "Sneha@123" },
  };

  const handleDemoLogin = async (demoType) => {
    const account = DEMO_LOGIN_ACCOUNTS[demoType];
    if (!account) return;
    setLoginEmail(account.email);
    setLoginPassword(account.password);
    await performSignIn(account.email, account.password);
  };

  /* ── Regular Email/Password Login ──────────────────── */
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    await performSignIn(loginEmail, loginPassword);
  };

  const runBoundedPreload = async (tasks = [], maxWaitMs = 4500) => {
    if (!Array.isArray(tasks) || tasks.length === 0) return;
    await Promise.race([
      Promise.allSettled(tasks),
      new Promise((resolve) => setTimeout(resolve, maxWaitMs)),
    ]);
  };

  const performSignIn = async (rawEmail, rawPassword) => {
    setLoginError("");
    setLoginSuccess("");

    const cleanEmail = String(rawEmail || "").trim().toLowerCase();
    const cleanPassword = String(rawPassword || "");
    if (!cleanEmail) {
      setLoginError("Please enter your email address.");
      return;
    }
    if (!cleanPassword) {
      setLoginError("Please enter your password.");
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setLoginError("No internet connection. Please check your network and try again.");
      return;
    }

    // Request browser notification permission right on the login click (keeps user gesture alive)
    const notificationPermPromise =
      isPushSupported() && Notification.permission === "default"
        ? Notification.requestPermission().catch(() => "default")
        : null;

    setIsLoginLoading(true);

    try {
      console.log(`🔐 [QueueLess Auth] Submitting Customer/User login to official endpoint: ${LOGIN_API_URL}`);
      const response = await fetch(resolveBackendUrl(LOGIN_API_URL), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleanEmail,
          password: cleanPassword,
        }),
      });

      const data = await response.json().catch(() => ({}));
      const statusLower = String(data?.status || "").trim().toLowerCase();
      const hasAccessToken = Boolean(
        data?.access_token ||
          data?.token ||
          data?.accessToken ||
          data?.jwt ||
          data?.data?.access_token ||
          data?.data?.token
      );
      const isExplicitLoginFailure =
        statusLower.includes("fail") ||
        statusLower === "error" ||
        String(data?.message || "").startsWith("ERR_");

      if (response.ok && !isExplicitLoginFailure && hasAccessToken) {
        try {
          const nextRecent = [
            cleanEmail,
            ...recentLoginEmails.filter((em) => em.toLowerCase() !== cleanEmail),
          ].slice(0, 5);
          setRecentLoginEmails(nextRecent);
          localStorage.setItem("ql_recent_login_emails", JSON.stringify(nextRecent));
        } catch {
          // Ignore storage error
        }

        const token =
          data.access_token ||
          data.token ||
          data.accessToken ||
          data.jwt ||
          data.data?.access_token ||
          data.data?.token;

        const returnedUser = data.user || data.data?.user || data.userData || null;

        const refreshToken =
          data.refresh_token ||
          data.refreshToken ||
          data.data?.refresh_token;

        const jwtPayload = token ? decodeJwt(token) : null;

        const roleCandidate =
          data.user_role ??
          data.roleid ??
          data.role_id ??
          returnedUser?.user_role ??
          returnedUser?.roleid ??
          jwtPayload?.user_role;
        const roleStrCandidate =
          data.role ??
          returnedUser?.role ??
          jwtPayload?.role;

        // 1. Check if the authenticated account is a Shop Owner (RESTRICTED)
        const isOwner = checkIsOwner({
          data,
          token,
          user: returnedUser,
          user_role: roleCandidate,
          role: roleStrCandidate,
          email: cleanEmail,
        });

        if (isOwner) {
          const ownerFullname =
            data.fullname ||
            data.full_name ||
            data.name ||
            returnedUser?.fullname ||
            returnedUser?.full_name ||
            returnedUser?.name ||
            jwtPayload?.name ||
            cleanEmail.split("@")[0];

          const ownerUser = {
            id: data.user_id ?? data.id ?? returnedUser?.user_id ?? returnedUser?.id ?? jwtPayload?.user_id ?? null,
            user_id: data.user_id ?? data.id ?? returnedUser?.user_id ?? returnedUser?.id ?? jwtPayload?.user_id ?? null,
            owner_id:
              data.owner_id ??
              data.ownerid ??
              data.ownerId ??
              data.owner?.owner_id ??
              data.owner?.ownerid ??
              returnedUser?.owner_id ??
              returnedUser?.ownerid ??
              jwtPayload?.owner_id ??
              jwtPayload?.ownerid ??
              null,
            fullname: ownerFullname,
            full_name: ownerFullname,
            name: formatName(ownerFullname),
            email: data.email || returnedUser?.email || jwtPayload?.email || cleanEmail,
            phone: data.phone || returnedUser?.phone || "",
            address: data.address || returnedUser?.address || "",
            profile_image: data.profile_image || returnedUser?.profile_image || null,
            joined_date: data.joined_date || returnedUser?.joined_date || null,
            role: "OWNER",
            user_role: roleCandidate || 3,
          };

          clearCustomerSession();
          if (token) {
            if (rememberMe) {
              localStorage.setItem("token", token);
              if (refreshToken) localStorage.setItem("refresh_token", refreshToken);
            } else {
              sessionStorage.setItem("token", token);
              if (refreshToken) sessionStorage.setItem("refresh_token", refreshToken);
            }
          }

          const ownerPayload = JSON.stringify(ownerUser);
          if (rememberMe) {
            localStorage.setItem("user", ownerPayload);
            localStorage.setItem("role", "OWNER");
          } else {
            sessionStorage.setItem("user", ownerPayload);
            sessionStorage.setItem("role", "OWNER");
          }

          setIsLoginLoading(false);
          setLoginSuccess(`Shop Owner login successful! Welcome, ${ownerFullname}`);
          setPreloadStatus("Loading your shops & owner dashboard...");
          const ownerPreloads = [
            authFetch(`${API_BASE}/users/me`, { method: "GET" }),
            (notificationPermPromise || Promise.resolve()).then(() =>
              subscribeToPushNotifications({ requestPermission: false }).catch(() => {})
            ),
          ];
          if (ownerUser.owner_id) {
            ownerPreloads.push(
              authFetch(`${API_BASE}/owners/shops?owner_id=${ownerUser.owner_id}&page=1&limit=50`, {
                method: "GET",
              })
            );
          }
          await runBoundedPreload(ownerPreloads, 2000);
          window.location.href = "/owner";
          return;
        }

        // 2. Check if the authenticated account is Counter Staff
        const isStaff = checkIsStaff({
          data,
          token,
          user: returnedUser,
          user_role: roleCandidate,
          role: roleStrCandidate,
          email: cleanEmail,
        });

        if (isStaff) {
          const staffFullname =
            data.fullname ||
            data.full_name ||
            data.name ||
            returnedUser?.fullname ||
            returnedUser?.full_name ||
            returnedUser?.name ||
            jwtPayload?.name ||
            cleanEmail.split("@")[0];

          const staffInfo =
            data.staff_info ||
            returnedUser?.staff_info ||
            data.data?.staff_info ||
            null;

          const staffUser = {
            id: data.user_id ?? data.id ?? returnedUser?.user_id ?? returnedUser?.id ?? jwtPayload?.user_id ?? null,
            user_id: data.user_id ?? data.id ?? returnedUser?.user_id ?? returnedUser?.id ?? jwtPayload?.user_id ?? null,
            staff_id:
              staffInfo?.staff_id ??
              data.staff_id ??
              data.staffid ??
              data.staff?.staff_id ??
              data.data?.staff_id ??
              returnedUser?.staff_id ??
              returnedUser?.staffid ??
              jwtPayload?.staff_id ??
              null,
            shop_id:
              staffInfo?.shop_id ??
              data.shop_id ??
              data.shopid ??
              data.assigned_shop_id ??
              data.shop?.shop_id ??
              data.staff?.shop_id ??
              data.data?.shop_id ??
              returnedUser?.shop_id ??
              returnedUser?.shopid ??
              returnedUser?.assigned_shop_id ??
              returnedUser?.shop?.shop_id ??
              jwtPayload?.shop_id ??
              jwtPayload?.shopid ??
              jwtPayload?.assigned_shop_id ??
              null,
            shop_name:
              staffInfo?.shop_name ??
              data.shop_name ??
              returnedUser?.shop_name ??
              null,
            counter_id:
              staffInfo?.current_counter_id ??
              data.counter_id ??
              data.staff?.counter_id ??
              returnedUser?.counter_id ??
              jwtPayload?.counter_id ??
              null,
            staff_info: staffInfo,
            fullname: staffFullname,
            full_name: staffFullname,
            name: formatName(staffFullname),
            email: data.email || returnedUser?.email || jwtPayload?.email || cleanEmail,
            phone: data.phone || returnedUser?.phone || "",
            profile_image: data.profile_image || returnedUser?.profile_image || null,
            role: "STAFF",
            user_role: roleCandidate || 4,
          };

          clearCustomerSession();
          if (token) {
            if (rememberMe) {
              localStorage.setItem("token", token);
              if (refreshToken) localStorage.setItem("refresh_token", refreshToken);
            } else {
              sessionStorage.setItem("token", token);
              if (refreshToken) sessionStorage.setItem("refresh_token", refreshToken);
            }
          }

          const staffPayload = JSON.stringify(staffUser);
          if (rememberMe) {
            localStorage.setItem("user", staffPayload);
            localStorage.setItem("role", "STAFF");
          } else {
            sessionStorage.setItem("user", staffPayload);
            sessionStorage.setItem("role", "STAFF");
          }
          if (staffUser.shop_id) {
            localStorage.setItem("ql_staff_shop_id", String(staffUser.shop_id));
          } else {
            localStorage.removeItem("ql_staff_shop_id");
          }

          setIsLoginLoading(false);
          setLoginSuccess(`Staff login successful! Welcome, ${staffFullname}`);
          setPreloadStatus("Loading your shop & live queue...");
          const staffPreloads = [
            authFetch(`${API_BASE}/users/me`, { method: "GET" }),
            (notificationPermPromise || Promise.resolve()).then(() =>
              subscribeToPushNotifications({ requestPermission: false }).catch(() => {})
            ),
          ];
          if (staffUser.shop_id) {
            staffPreloads.push(authFetch(`${API_BASE}/shops/${staffUser.shop_id}`, { method: "GET" }));
          }
          await runBoundedPreload(staffPreloads, 2000);
          window.location.href = "/staff";
          return;
        }

        // 3. Check if the authenticated account is an Administrator
        const isAdmin = checkIsAdmin({
          data,
          token,
          user: returnedUser,
          user_role: roleCandidate,
          role: roleStrCandidate,
          email: cleanEmail,
        });

        if (!isAdmin) {
          // Regular Customer / User: populate with EXACT real data from API response!
          const userFullname =
            data.fullname ||
            data.name ||
            returnedUser?.fullname ||
            returnedUser?.name ||
            jwtPayload?.name ||
            cleanEmail.split("@")[0];

          const userEmail =
            data.email ||
            returnedUser?.email ||
            jwtPayload?.email ||
            cleanEmail;

          const userPhone =
            data.phone ||
            returnedUser?.phone ||
            "";

          const userAddress =
            data.address ||
            returnedUser?.address ||
            "";

          const userJoinedDate =
            data.joined_date ||
            returnedUser?.joined_date ||
            null;

          const userProfileImage =
            data.profile_image ||
            returnedUser?.profile_image ||
            null;

          const userId =
            data.user_id ??
            data.id ??
            returnedUser?.user_id ??
            returnedUser?.id ??
            jwtPayload?.user_id ??
            null;

          const customerUser = {
            id: userId,
            user_id: userId,
            fullname: userFullname,
            name: formatName(userFullname),
            email: userEmail,
            phone: userPhone,
            address: userAddress,
            location: userAddress,
            profile_image: userProfileImage,
            avatar: userProfileImage,
            joined_date: userJoinedDate,
            role: data.user_role || returnedUser?.role || "Customer",
            user_role: data.user_role || returnedUser?.user_role || "Customer",
          };

          clearCustomerSession();
          if (token) {
            if (rememberMe) {
              localStorage.setItem("token", token);
              if (refreshToken) localStorage.setItem("refresh_token", refreshToken);
            } else {
              sessionStorage.setItem("token", token);
              if (refreshToken) sessionStorage.setItem("refresh_token", refreshToken);
            }
          }

          try {
            if (userProfileImage) {
              localStorage.setItem("customerAvatar", userProfileImage);
            } else {
              localStorage.removeItem("customerAvatar");
            }
          } catch {
            // Ignore avatar cache quota failure
          }

          if (rememberMe) {
            safeStoreUserRecord(localStorage, customerUser, "CUSTOMER");
          } else {
            safeStoreUserRecord(sessionStorage, customerUser, "CUSTOMER");
          }

          setIsLoginLoading(false);
          setLoginSuccess(`Customer login successful! Welcome, ${userFullname}`);
          setPreloadStatus("Loading nearby shops & your bookings...");
          await runBoundedPreload(
            [
              fetchCustomerShops({ forceRefresh: true }),
              fetchCustomerBookingsFromApi(),
              (notificationPermPromise || Promise.resolve()).then(() =>
                subscribeToPushNotifications({ requestPermission: false }).catch(() => {})
              ),
            ],
            2500
          );
          try {
            sessionStorage.setItem("ql_intro_shown", "1");
          } catch {
            // Ignore storage errors
          }
          window.location.href = "/";
          return;
        }

        const user = returnedUser || {
          email: cleanEmail,
          name: data.name || cleanEmail.split("@")[0],
          role: "ADMIN",
          user_role: 1,
        };

        clearTokens();
        if (token) {
          if (rememberMe) {
            localStorage.setItem("token", token);
            localStorage.setItem("ql_admin_token", token);
            if (refreshToken) {
              localStorage.setItem("refresh_token", refreshToken);
            }
          } else {
            sessionStorage.setItem("token", token);
            if (refreshToken) {
              sessionStorage.setItem("refresh_token", refreshToken);
            }
          }
        }

        if (user) {
          const userPayload = JSON.stringify(user);
          if (rememberMe) {
            localStorage.setItem("user", userPayload);
            localStorage.setItem("role", "ADMIN");
          } else {
            sessionStorage.setItem("user", userPayload);
            sessionStorage.setItem("role", "ADMIN");
          }
        }

        setLoginSuccess("Administrator login successful! Redirecting to dashboard...");
        await runBoundedPreload(
          [
            (notificationPermPromise || Promise.resolve()).then(() =>
              subscribeToPushNotifications({ requestPermission: false }).catch(() => {})
            ),
          ],
          1500
        );
        setTimeout(() => {
          window.location.href = "/admin";
        }, 600);
      } else {
        const rawError = formatApiError(data, "");
        const lower = String(rawError).toLowerCase();
        const isOffline =
          typeof navigator !== "undefined" && navigator.onLine === false;
        const isProxyOrNetworkError =
          isOffline ||
          response.status === 0 ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504 ||
          (response.status >= 500 && !rawError) ||
          lower.includes("network") ||
          lower.includes("failed to fetch") ||
          lower.includes("connect");

        let formattedMessage = "Unable to sign in right now. Please try again.";

        if (isProxyOrNetworkError) {
          formattedMessage = isOffline
            ? "No internet connection. Please check your network and try again."
            : "Unable to connect to the server. Please check your internet connection and try again.";
        } else if (
          lower.includes("err_user_not_found") ||
          lower.includes("user_not_found") ||
          lower.includes("not found")
        ) {
          formattedMessage = "No account found with this email address.";
        } else if (
          lower.includes("err_account_inactive") ||
          lower.includes("inactive") ||
          lower.includes("disabled")
        ) {
          formattedMessage = "Your account is currently inactive. Please contact administrator.";
        } else if (
          response.status === 401 ||
          lower.includes("invalid") ||
          lower.includes("incorrect") ||
          lower.includes("password")
        ) {
          formattedMessage = "Incorrect email or password. Please try again or use 'Forgot password?'.";
        } else if (rawError && !rawError.startsWith("ERR_")) {
          formattedMessage = rawError;
        }

        setLoginError(formattedMessage);
      }
    } catch {
      const isOffline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      setLoginError(
        isOffline
          ? "No internet connection. Please check your network and try again."
          : "Unable to connect to the server. Please check your internet connection and try again."
      );
    } finally {
      setIsLoginLoading(false);
    }
  };

  /* ── Register Submit -> Open OTP Modal ────────────── */
  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setRegError("");
    setRegSuccess("");
    setSendingError("");

    const cleanName = regName.trim();
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanPhone = regPhone.trim().replace(/\D/g, "");

    if (!cleanName) {
      setRegError("Please enter your full name.");
      return;
    }
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setRegError("Please enter a valid email address.");
      return;
    }
    if (!cleanPhone || cleanPhone.length !== 10) {
      setRegError("Please enter a valid 10-digit phone number.");
      return;
    }
    if (regPassword.length < 8) {
      setRegError("Password must be at least 8 characters long.");
      return;
    }
    if (strengthScore < 2) {
      setRegError("Password is too weak. Please include numbers, uppercase or special characters.");
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setRegError("Passwords do not match!");
      return;
    }

    // Instantly open the OTP modal
    setIsOtpModalOpen(true);
    setIsSendingCode(true);
    setSendingError("");

    const initiatePromise = initiateSignup({
      fullname: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      user_role: 2,
    })
      .then((result) => {
        setSignupToken(result.signup_token);
        setIsSendingCode(false);
        return result.signup_token;
      })
      .catch((err) => {
        const msg = err?.message || "Failed to send verification code. Please check your details.";
        setSendingError(msg);
        setIsSendingCode(false);
        throw err;
      });

    pendingInitiateRef.current = initiatePromise;
  };

  /* ── Verify OTP and Create Account ────────────────── */
  const handleVerifyOtp = async (otpCode) => {
    let tokenToUse = signupToken;
    if (!tokenToUse && pendingInitiateRef.current) {
      tokenToUse = await pendingInitiateRef.current.catch(() => null);
    }

    if (!tokenToUse) {
      throw new Error(sendingError || "Sending code failed. Please click Resend Code.");
    }

    await verifySignupOtp({
      signup_token: tokenToUse,
      otp: otpCode,
      password: regPassword,
    });

    setIsOtpModalOpen(false);
    setLoginSuccess("Account created successfully! Please log in.");
    setLoginEmail(regEmail);

    setRegName("");
    setRegEmail("");
    setRegPhone("");
    setRegPassword("");
    setRegConfirmPassword("");
    setSignupToken("");
    pendingInitiateRef.current = null;

    setTimeout(() => {
      handleSwitchToLogin();
    }, 1000);
  };

  /* ── Resend OTP ────────────────────────────────────── */
  const handleResendOtp = async () => {
    setSendingError("");
    setIsSendingCode(true);
    const cleanName = regName.trim();
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanPhone = regPhone.trim().replace(/\D/g, "");

    try {
      const result = await initiateSignup({
        fullname: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        user_role: 2,
      });

      setSignupToken(result.signup_token);
      return result;
    } catch (err) {
      setSendingError(err?.message || "Failed to resend verification code.");
      throw err;
    } finally {
      setIsSendingCode(false);
    }
  };

  return (
    <div className={`ql-login-page ${mode === "register" ? "ql-signup-active" : "ql-login-active"}`}>
      <div className="ql-login-split">
        {/* ── FORM COLUMN (LEFT ON LOGIN, SLIDES TO RIGHT ON SIGNUP) ── */}
        <div className="ql-login-left">
          <div className="ql-login-form-wrap">
            {/* Brand Logo */}
            <div
              className="ql-logo-box"
              onClick={() => (window.location.href = "/")}
              style={{ cursor: "pointer" }}
              title="Return to Home"
            >
              <img
                src="/queueless-logo-card.png"
                alt="QueueLess"
                className="ql-brand-logo"
              />
            </div>

            {mode === "register" ? (
              /* ── REGISTER / CREATE ACCOUNT VIEW ── */
              <div className="ql-pane-fade" key="register-pane">
                <h1 className="ql-title">Create an Account</h1>
                <p className="ql-subtitle">Join QueueLess for smarter, faster queue management</p>

                {/* Alerts */}
                {regError && (
                  <div className="ql-alert-banner ql-alert-error" role="alert" onClick={() => setRegError("")}>
                    <span>{regError}</span>
                    <button type="button" className="ql-alert-dismiss">✕</button>
                  </div>
                )}
                {regSuccess && (
                  <div className="ql-alert-banner ql-alert-success" role="status" onClick={() => setRegSuccess("")}>
                    <span>{regSuccess}</span>
                    <button type="button" className="ql-alert-dismiss">✕</button>
                  </div>
                )}

                <form onSubmit={handleRegisterSubmit} className="ql-form" noValidate>
                  {/* Full Name */}
                  <div className="ql-input-group">
                    <span className="ql-input-icon">
                      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                        <circle cx="12" cy="7" r="4" />
                      </svg>
                    </span>
                    <input
                      id="ql-reg-name"
                      type="text"
                      placeholder="Enter your full name"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      required
                    />
                  </div>

                  {/* Email Address */}
                  <div className="ql-input-group">
                    <span className="ql-input-icon">
                      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="2" y="4" width="20" height="16" rx="2" />
                        <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                      </svg>
                    </span>
                    <input
                      id="ql-reg-email"
                      type="email"
                      autoComplete="username email"
                      placeholder="Enter your email address"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      required
                    />
                  </div>

                  {/* Phone Number */}
                  <div className="ql-input-group">
                    <span className="ql-input-icon">
                      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                      </svg>
                    </span>
                    <input
                      id="ql-reg-phone"
                      type="tel"
                      placeholder="Enter 10-digit phone number"
                      maxLength={10}
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                      required
                    />
                  </div>

                  {/* Password */}
                  <div className="ql-input-group">
                    <span className="ql-input-icon">
                      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                    </span>
                    <input
                      id="ql-reg-password"
                      type={showRegPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Create a strong password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="ql-eye-btn"
                      onClick={() => setShowRegPassword(!showRegPassword)}
                      aria-label={showRegPassword ? "Hide password" : "Show password"}
                    >
                      {showRegPassword ? (
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      ) : (
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      )}
                    </button>
                  </div>

                  {/* Password Strength Indicator */}
                  {regPassword && (
                    <div className="ql-strength-box">
                      <div className="ql-strength-header">
                        <span className="ql-strength-text">Password Strength:</span>
                        <span className="ql-strength-badge" style={{ color: strengthInfo.color }}>
                          {strengthInfo.label}
                        </span>
                      </div>
                      <div className="ql-strength-bars">
                        {[1, 2, 3, 4].map((seg) => (
                          <div
                            key={seg}
                            className="ql-strength-seg"
                            style={{
                              background: seg <= strengthScore ? strengthInfo.color : "#e2e8f0",
                            }}
                          />
                        ))}
                      </div>
                      <div className="ql-strength-reqs">
                        <span className={`ql-req-chip ${hasMinLength ? "ql-req-met" : ""}`}>
                          {hasMinLength ? "✓" : "○"} 8+ chars
                        </span>
                        <span className={`ql-req-chip ${hasUppercase ? "ql-req-met" : ""}`}>
                          {hasUppercase ? "✓" : "○"} Uppercase
                        </span>
                        <span className={`ql-req-chip ${hasNumber ? "ql-req-met" : ""}`}>
                          {hasNumber ? "✓" : "○"} Number
                        </span>
                        <span className={`ql-req-chip ${hasSpecial ? "ql-req-met" : ""}`}>
                          {hasSpecial ? "✓" : "○"} Symbol
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Confirm Password */}
                  <div className={`ql-input-group ${regConfirmPassword ? (isPasswordMatched ? "ql-input-match" : "ql-input-mismatch") : ""}`}>
                    <span className="ql-input-icon">
                      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                    </span>
                    <input
                      id="ql-reg-confirm-password"
                      type={showRegConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Confirm your password"
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="ql-eye-btn"
                      onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                      aria-label={showRegConfirmPassword ? "Hide password" : "Show password"}
                    >
                      {showRegConfirmPassword ? (
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      ) : (
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      )}
                    </button>
                  </div>

                  {/* Password Match Indicator */}
                  {regConfirmPassword && (
                    <div className={`ql-match-indicator ${isPasswordMatched ? "ql-matched" : "ql-mismatched"}`}>
                      {isPasswordMatched ? (
                        <>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <span>Passwords match</span>
                        </>
                      ) : (
                        <>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10" />
                            <line x1="15" y1="9" x2="9" y2="15" />
                            <line x1="9" y1="9" x2="15" y2="15" />
                          </svg>
                          <span>Passwords do not match</span>
                        </>
                      )}
                    </div>
                  )}

                  {/* Submit Button */}
                  <button
                    type="submit"
                    className="ql-btn-primary"
                    disabled={isSendingCode}
                  >
                    {isSendingCode ? (
                      <>
                        <span className="ql-spinner-circle" />
                        <span>Creating Account...</span>
                      </>
                    ) : (
                      <span>Create Account &rarr;</span>
                    )}
                  </button>
                </form>

                {/* Footer Switch to Login */}
                <div className="ql-footer-prompt">
                  <span>Already have an account? </span>
                  <button
                    type="button"
                    className="ql-signup-btn"
                    onClick={handleSwitchToLogin}
                  >
                    Sign In
                  </button>
                </div>
              </div>
            ) : (
              /* ── LOG IN VIEW ── */
              <div className="ql-pane-fade" key="login-pane">
                <h1 className="ql-title">Welcome Back!</h1>
                <p className="ql-subtitle">Please sign in to access your QueueLess account</p>

                {/* Alerts */}
                {loginError && (
                  <div className="ql-alert-banner ql-alert-error" role="alert" onClick={() => setLoginError("")}>
                    <span>{loginError}</span>
                    <button type="button" className="ql-alert-dismiss">✕</button>
                  </div>
                )}
                {loginSuccess && (
                  <div className="ql-alert-banner ql-alert-success" role="status" onClick={() => setLoginSuccess("")}>
                    <span>{loginSuccess}</span>
                    <button type="button" className="ql-alert-dismiss">✕</button>
                  </div>
                )}

                {/* Form */}
                <form onSubmit={handleLoginSubmit} className="ql-form" noValidate>
                  {/* Email Field */}
                  <div className="ql-email-suggest-wrap" ref={emailSuggestWrapRef}>
                    <div className="ql-input-group">
                      <span className="ql-input-icon">
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="2" y="4" width="20" height="16" rx="2" />
                          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                        </svg>
                      </span>
                      <input
                        id="ql-input-email"
                        name={allowLoginAutofill ? "email" : "ql_login_email"}
                        type="email"
                        autoComplete={allowLoginAutofill ? "username" : "off"}
                        onPointerDown={() => {
                          setAllowLoginAutofill(true);
                          setShowEmailSuggestions(true);
                        }}
                        onFocus={() => {
                          setAllowLoginAutofill(true);
                          setShowEmailSuggestions(true);
                        }}
                        placeholder="Enter your email address"
                        value={loginEmail}
                        onChange={(e) => {
                          setLoginEmail(e.target.value);
                          setShowEmailSuggestions(true);
                        }}
                        required
                      />
                    </div>

                    {showEmailSuggestions &&
                      recentLoginEmails.filter((em) =>
                        !loginEmail.trim() || em.toLowerCase().includes(loginEmail.trim().toLowerCase())
                      ).length > 0 && (
                        <div className="ql-email-suggestions-menu">
                          {recentLoginEmails
                            .filter((em) =>
                              !loginEmail.trim() || em.toLowerCase().includes(loginEmail.trim().toLowerCase())
                            )
                            .map((em) => (
                              <div key={em} className="ql-email-suggestion-row">
                                <button
                                  type="button"
                                  className="ql-email-suggestion-btn"
                                  onClick={() => {
                                    setLoginEmail(em);
                                    setShowEmailSuggestions(false);
                                    document.getElementById("ql-input-password")?.focus();
                                  }}
                                >
                                  <span>✉️</span>
                                  <span>{em}</span>
                                </button>
                                <button
                                  type="button"
                                  className="ql-email-suggestion-remove"
                                  title="Remove saved email"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const filtered = recentLoginEmails.filter((item) => item !== em);
                                    setRecentLoginEmails(filtered);
                                    try {
                                      localStorage.setItem("ql_recent_login_emails", JSON.stringify(filtered));
                                    } catch {
                                      // Ignore storage error
                                    }
                                  }}
                                >
                                  ✕
                                </button>
                              </div>
                            ))}
                        </div>
                      )}
                  </div>

                  {/* Password Field */}
                  <div className="ql-input-group">
                    <span className="ql-input-icon">
                      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                    </span>
                    <input
                      id="ql-input-password"
                      name={allowLoginAutofill ? "password" : "ql_login_password"}
                      type={showLoginPassword ? "text" : "password"}
                      autoComplete={allowLoginAutofill ? "current-password" : "new-password"}
                      onPointerDown={() => setAllowLoginAutofill(true)}
                      onFocus={() => setAllowLoginAutofill(true)}
                      placeholder="Enter your password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="ql-eye-btn"
                      onClick={() => setShowLoginPassword(!showLoginPassword)}
                      aria-label={showLoginPassword ? "Hide password" : "Show password"}
                    >
                      {showLoginPassword ? (
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      ) : (
                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      )}
                    </button>
                  </div>

                  {/* Log In Button */}
                  <button
                    type="submit"
                    className="ql-btn-primary"
                    disabled={isLoginLoading}
                  >
                    {isLoginLoading ? (
                      <>
                        <span className="ql-spinner-circle" />
                        <span>Signing in...</span>
                      </>
                    ) : (
                      <span>Sign In &rarr;</span>
                    )}
                  </button>

                  {/* Forgot Password Link (Below button, right-aligned) */}
                  <div className="ql-forgot-wrap">
                    <button
                      type="button"
                      className="ql-forgot-btn"
                      onClick={handleSwitchToForgot}
                      disabled={isForgotLoading || isLoginLoading}
                      title="Send password reset link to the email entered above"
                    >
                      {isForgotLoading ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                          <span
                            className="ql-spinner-circle"
                            style={{
                              width: "12px",
                              height: "12px",
                              borderWidth: "1.5px",
                              borderTopColor: "var(--ql-primary, #2563eb)",
                            }}
                          />
                          <span>Sending reset link...</span>
                        </span>
                      ) : (
                        "Forgot password?"
                      )}
                    </button>
                  </div>
                </form>

                {/* Divider */}
                <div className="ql-divider">
                  <span className="ql-div-line" />
                  <span className="ql-div-text">or continue with</span>
                  <span className="ql-div-line" />
                </div>

                {/* Continue with Google */}
                <button
                  type="button"
                  className="ql-btn-google"
                  onClick={handleGoogleClick}
                  disabled={isGoogleLoading}
                >
                  {isGoogleLoading ? (
                    <>
                      <span className="ql-spinner-circle ql-spinner-dark" />
                      <span>Connecting Google...</span>
                    </>
                  ) : (
                    <>
                      <svg width="20" height="20" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.11 0-5.74-2.1-6.68-4.93H1.36v3.15C3.33 21.35 7.4 24 12 24z" />
                        <path fill="#FBBC05" d="M5.32 14.27c-.24-.72-.38-1.49-.38-2.27s.14-1.55.38-2.27V6.58H1.36A11.94 11.94 0 0 0 0 12c0 1.92.45 3.74 1.36 5.42l3.96-3.15z" />
                        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.4 0 3.33 2.65 1.36 6.58l3.96 3.15c.94-2.83 3.57-4.98 6.68-4.98z" />
                      </svg>
                      <span>Continue with Google</span>
                    </>
                  )}
                </button>

                {/* Sign Up Footer */}
                <div className="ql-footer-prompt">
                  <span>Don't have an account? </span>
                  <button
                    type="button"
                    className="ql-signup-btn"
                    onClick={handleSwitchToRegister}
                  >
                    Create an Account
                  </button>
                </div>

                {/* ── TEMP DEMO LOGIN (DELETE AFTER TESTING) ── */}
                <div className="ql-demo-box">
                  <div className="ql-demo-label">Quick Test Login (No Password)</div>
                  <div className="ql-demo-grid">
                    <button
                      type="button"
                      className="ql-demo-btn"
                      disabled={isLoginLoading}
                      onClick={() => handleDemoLogin("owner")}
                    >
                      🏪 Owner
                    </button>
                    <button
                      type="button"
                      className="ql-demo-btn"
                      disabled={isLoginLoading}
                      onClick={() => handleDemoLogin("staff")}
                    >
                      🎧 Staff
                    </button>
                    <button
                      type="button"
                      className="ql-demo-btn"
                      disabled={isLoginLoading}
                      onClick={() => handleDemoLogin("customer")}
                    >
                      👤 Customer
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── HERO SCENE COLUMN (RIGHT ON LOGIN, SLIDES TO LEFT ON SIGNUP) ── */}
        <div className="ql-login-right">
          <div className="ql-hero-scene-wrap">
            <div className="ql-hero-headline-wrap" key={mode}>
              <h2 className="ql-hero-heading">
                {mode === "register" ? (
                  <>
                    Get Started with <span className="ql-hero-brand-blue">QueueLess</span>
                  </>
                ) : (
                  <>
                    Smarter <span className="ql-hero-brand-blue">Queue</span> Management
                  </>
                )}
              </h2>
              <div className="ql-hero-accent-bar" />
            </div>

            <img
              src="/queueless-login-scene-feathered.png"
              alt="QueueLess Smart Queue Display Token A-042"
              className="ql-hero-artwork"
            />
          </div>
        </div>
      </div>

      {/* Post-Login Preload Loader Overlay */}
      {preloadStatus && (
        <QueueLessLoader
          fullScreen
          title="Setting up QueueLess..."
          subtitle={preloadStatus}
        />
      )}

      {/* Forgot Password Modal */}
      <ForgotPasswordModal
        isOpen={isForgotModalOpen}
        onClose={() => setIsForgotModalOpen(false)}
        initialEmail={loginEmail}
      />

      {/* Email OTP Verification Modal for Registration */}
      <EmailOtpModal
        isOpen={isOtpModalOpen}
        email={regEmail}
        isSendingCode={isSendingCode}
        sendingError={sendingError}
        onVerifyOtp={handleVerifyOtp}
        onResendOtp={handleResendOtp}
        onCancel={() => {
          setIsOtpModalOpen(false);
          setIsSendingCode(false);
        }}
      />
    </div>
  );
}
