import { useEffect } from "react";
import { useNavigate } from "react-router";
import { CustomerHome } from "./CustomerHome";
import { QueueLessSplash } from "./components/QueueLessSplash";
import { checkIsAdmin, checkIsOwner, checkIsStaff } from "./authRole";

function getNonCustomerRedirectTarget() {
  const token =
    localStorage.getItem("token") ||
    localStorage.getItem("ql_admin_token") ||
    sessionStorage.getItem("token");

  if (!token) return null;

  const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
  let user = null;
  try {
    user = JSON.parse(userStr);
  } catch {
    // Ignore malformed user JSON
  }

  const role = localStorage.getItem("role") || sessionStorage.getItem("role") || user?.role;
  if (checkIsAdmin({ user, role, token, email: user?.email })) return "/admin";
  if (checkIsOwner({ user, role, token, email: user?.email })) return "/owner";
  if (checkIsStaff({ user, role, token, email: user?.email })) return "/staff";
  return null;
}

export default function App() {
  const navigate = useNavigate();
  const redirectTarget = getNonCustomerRedirectTarget();

  useEffect(() => {
    if (redirectTarget) {
      navigate(redirectTarget, { replace: true });
    }
  }, [navigate, redirectTarget]);

  if (redirectTarget) {
    return null;
  }

  return (
    <>
      <QueueLessSplash />
      <CustomerHome />
    </>
  );
}

