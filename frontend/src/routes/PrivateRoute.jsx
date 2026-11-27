import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from "../contexts/AuthContext";

export default function PrivateRoute() {
  const { isAuth, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-600">Chargement...</p>
      </div>
    );
  }

  return isAuth ? <Outlet /> : <Navigate to="/login" replace />;
}
