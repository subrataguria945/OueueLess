import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { BrowserRouter, Route, Routes } from "react-router";
import { CustomerHome } from './CustomerHome.jsx';
import { CustomerPortal } from './CustomerPortal.jsx';
import { CustomerProfilePage } from './CustomerProfilePage.jsx';
import { Login } from './Login.jsx';
import { ForgotPassword } from './ForgotPassword.jsx';
import { AdminDashboard } from './AdminDashboard.jsx';
import { OwnerDashboard } from './OwnerDashboard.jsx';
import { StaffDashboard } from './staff/StaffDashboard.jsx';
import { warmupBackendServer } from './authApi';

// ⚡ Wake up Render backend immediately on app launch so it's awake before user submits forms
warmupBackendServer();

// Periodically keep server warm every 12 minutes while user has the tab open
setInterval(() => {
    warmupBackendServer();
}, 12 * 60 * 1000);

<<<<<<< Updated upstream
createRoot(document.getElementById('root')).render(
    <BrowserRouter>
        <Routes>
            <Route path="/" element={<App />}></Route>
            <Route path="/home" element={<CustomerHome />}></Route>
            <Route path="/customer" element={<CustomerProfilePage />}></Route>
            <Route path="/customer/profile" element={<CustomerProfilePage />}></Route>
            <Route path="/profile" element={<CustomerProfilePage />}></Route>
            <Route path="/customer/*" element={<CustomerPortal />}></Route>
            <Route path="/login" element={<Login />}></Route>
            <Route path="/register" element={<Login initialMode="register" />}></Route>
            <Route path="/forgot-password" element={<ForgotPassword />}></Route>
            <Route path="/admin/*" element={<AdminDashboard />}></Route>
        </Routes>
    </BrowserRouter>
=======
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
            <Routes>
                <Route path="/" element={<App />}></Route>
                <Route path="/home" element={<CustomerHome />}></Route>
                <Route path="/landing" element={<CustomerHome />}></Route>
                <Route path="/customer" element={<CustomerHome />}></Route>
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
        </BrowserRouter>
    </RootErrorBoundary>
>>>>>>> Stashed changes
)
