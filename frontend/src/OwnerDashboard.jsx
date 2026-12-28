import { Routes, Route, Navigate } from "react-router";
import { OwnerProvider } from "./owner/OwnerContext";
import { OwnerLayout } from "./owner/OwnerLayout";
import { OwnerOverviewPage } from "./owner/pages/OwnerOverviewPage";
import { OwnerShopsPage } from "./owner/pages/OwnerShopsPage";
import { OwnerShopDetailPage } from "./owner/pages/OwnerShopDetailPage";
import { OwnerShopFormPage } from "./owner/pages/OwnerShopFormPage";
import { OwnerQueuePage } from "./owner/pages/OwnerQueuePage";
import { OwnerStaffPage } from "./owner/pages/OwnerStaffPage";
import { OwnerPaymentsPage } from "./owner/pages/OwnerPaymentsPage";
import { OwnerProfilePage } from "./owner/pages/OwnerProfilePage";
import { checkIsOwner } from "./authRole";

export function OwnerDashboard() {
  const token =
    localStorage.getItem("token") ||
    sessionStorage.getItem("token");

  const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
  const user = (() => {
    try {
      return JSON.parse(userStr);
    } catch {
      return null;
    }
  })();

  const role = localStorage.getItem("role") || sessionStorage.getItem("role") || user?.role;
  const isOwner = checkIsOwner({
    user,
    role,
    user_role: user?.user_role,
    token,
    email: user?.email,
  });

  if (!token || !isOwner) {
    return <Navigate to="/login" replace />;
  }

  return (
    <OwnerProvider>
      <OwnerLayout>
        <Routes>
          <Route path="/" element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<OwnerOverviewPage />} />
          <Route path="shops" element={<OwnerShopsPage />} />
          <Route path="shops/new" element={<OwnerShopFormPage />} />
          <Route path="shops/:id" element={<OwnerShopDetailPage />} />
          <Route path="shops/:id/edit" element={<OwnerShopFormPage />} />
          <Route path="queue" element={<OwnerQueuePage />} />
          <Route path="payments" element={<OwnerPaymentsPage />} />
          <Route path="staff" element={<OwnerStaffPage />} />
          <Route path="profile" element={<OwnerProfilePage />} />
          <Route path="*" element={<Navigate to="dashboard" replace />} />
        </Routes>
      </OwnerLayout>
    </OwnerProvider>
  );
}

export default OwnerDashboard;
