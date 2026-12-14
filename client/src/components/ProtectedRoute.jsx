import { Navigate, useLocation } from "react-router-dom";
import { getHomeRouteForRole, roleMatches, useAuth } from "../utils/auth.jsx";

export default function ProtectedRoute({ allowedRoles, children }) {
  const { isAuthenticated, role } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !roleMatches(role, allowedRoles)) {
    return <Navigate to={getHomeRouteForRole(role)} replace />;
  }

  return children;
}
