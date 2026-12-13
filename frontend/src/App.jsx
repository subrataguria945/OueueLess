import { useEffect } from "react";
import { useNavigate } from "react-router";
import { CustomerHome } from "./CustomerHome";
import { checkIsAdmin, checkIsOwner, checkIsStaff } from "./authRole";

export default function App() {
  const navigate = useNavigate();

  useEffect(() => {
    const token =
      localStorage.getItem("token") ||
      localStorage.getItem("ql_admin_token") ||
      sessionStorage.getItem("token");

    const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
    let user = null;
    try {
      user = JSON.parse(userStr);
    } catch {}

    const role = localStorage.getItem("role") || sessionStorage.getItem("role") || user?.role;

    if (token) {
      if (checkIsAdmin({ user, role, token, email: user?.email })) {
        navigate("/admin", { replace: true });
        return;
      }
      if (checkIsOwner({ user, role, token, email: user?.email })) {
        navigate("/owner", { replace: true });
        return;
      }
      if (checkIsStaff({ user, role, token, email: user?.email })) {
        navigate("/staff", { replace: true });
        return;
      }
    }
  }, [navigate]);

  return <CustomerHome />;
}

