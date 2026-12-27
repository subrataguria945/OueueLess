import { Component, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { BrowserRouter, Route, Routes } from "react-router";
import { CustomerHome } from './CustomerHome.jsx';
import { warmupBackendServer } from './authApi';
import { preloadCustomerShops } from './shopUtils';
import { applyCustomerThemeToDom, getStoredCustomerTheme } from './customer/useCustomerTheme';
import { markIntroShown } from './components/QueueLessSplash';
import './customerDarkTheme.css';

// If user opened directly on an inner route (/search, /shop/:id, /profile, etc.),
// never replay the Home intro splash when they later navigate back to "/".
if (typeof window !== 'undefined' && window.location.pathname !== '/') {
  markIntroShown();
}

// Lazy-load secondary & role routes so initial JS bundle stays small and fast
const CustomerSearchPage = lazy(() => import('./CustomerSearchPage.jsx').then((m) => ({ default: m.CustomerSearchPage })));
const CustomerShopDetailsPage = lazy(() => import('./CustomerShopDetailsPage.jsx').then((m) => ({ default: m.CustomerShopDetailsPage })));
const CustomerPortal = lazy(() => import('./CustomerPortal.jsx').then((m) => ({ default: m.CustomerPortal })));
const CustomerProfilePage = lazy(() => import('./CustomerProfilePage.jsx').then((m) => ({ default: m.CustomerProfilePage })));
const Login = lazy(() => import('./Login.jsx').then((m) => ({ default: m.Login })));
const ForgotPassword = lazy(() => import('./ForgotPassword.jsx').then((m) => ({ default: m.ForgotPassword })));
const AdminDashboard = lazy(() => import('./AdminDashboard.jsx').then((m) => ({ default: m.AdminDashboard })));
const OwnerDashboard = lazy(() => import('./OwnerDashboard.jsx').then((m) => ({ default: m.OwnerDashboard })));
const StaffDashboard = lazy(() => import('./staff/StaffDashboard.jsx').then((m) => ({ default: m.StaffDashboard })));

// Apply saved Customer theme before first paint to prevent flash
applyCustomerThemeToDom(getStoredCustomerTheme());

// ⚡ Wake up Render backend & preload shops immediately on app launch before first page renders
warmupBackendServer();
preloadCustomerShops();

// Periodically keep server warm every 12 minutes while user has the tab open
setInterval(() => {
    warmupBackendServer();
}, 12 * 60 * 1000);

class RootErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("QueueLess Application Error:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      const errorMessage = this.state.error?.message || "";
      return (
        <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: "sans-serif", padding: "20px", background: "#f8fafc", textAlign: "center" }}>
          <h2 style={{ color: "#0f172a", marginBottom: "8px" }}>Something went wrong loading QueueLess</h2>
          <p style={{ color: "#64748b", maxWidth: "500px", marginBottom: errorMessage ? "12px" : "20px" }}>An unexpected error occurred while rendering the page. Please click reload to refresh.</p>
          {errorMessage && (
            <pre style={{ color: "#dc2626", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "8px", padding: "10px 14px", maxWidth: "560px", fontSize: "12px", whiteSpace: "pre-wrap", wordBreak: "break-word", marginBottom: "20px" }}>
              {errorMessage}
            </pre>
          )}
          <button
            onClick={() => {
              [
                "ql_shops",
                "ql_customer_coords",
                "ql_customer_location",
                "activeToken",
                "active_token",
                "customer_token_history",
                "customer_notifications",
                "customer_favorite_shops",
              ].forEach((k) => {
                try {
                  localStorage.removeItem(k);
                } catch {
                  // Ignore storage cleanup errors
                }
              });
              window.location.href = "/";
            }}
            style={{ padding: "10px 24px", background: "#1665d8", color: "#fff", border: "none", borderRadius: "8px", fontWeight: "600", cursor: "pointer" }}
          >
            Reload Home
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(
    <RootErrorBoundary>
        <BrowserRouter>
            <Suspense fallback={<div style={{ minHeight: "100vh", background: getStoredCustomerTheme() === "dark" ? "#0b1220" : "#f8fafc" }} />}>
            <Routes>
                <Route path="/" element={<App />}></Route>
                <Route path="/home" element={<CustomerHome />}></Route>
                <Route path="/landing" element={<CustomerHome />}></Route>
                <Route path="/customer" element={<CustomerHome />}></Route>
                <Route path="/search" element={<CustomerSearchPage />}></Route>
                <Route path="/shop/:shopId" element={<CustomerShopDetailsPage />}></Route>
                <Route path="/shops/:shopId" element={<CustomerShopDetailsPage />}></Route>
                <Route path="/customer/profile" element={<CustomerProfilePage />}></Route>
                <Route path="/profile" element={<CustomerProfilePage />}></Route>
                <Route path="/customer/*" element={<CustomerPortal />}></Route>
                <Route path="/login" element={<Login />}></Route>
                <Route path="/register" element={<Login initialMode="register" />}></Route>
                <Route path="/forgot-password" element={<ForgotPassword />}></Route>
                <Route path="/admin/*" element={<AdminDashboard />}></Route>
                <Route path="/owner/*" element={<OwnerDashboard />}></Route>
                <Route path="/staff/*" element={<StaffDashboard />}></Route>
            </Routes>
            </Suspense>
        </BrowserRouter>
    </RootErrorBoundary>
)
