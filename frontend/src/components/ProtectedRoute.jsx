import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import LoadingState from './LoadingState.jsx';

export function homeForRole(role) {
  return role === 'faculty' ? '/faculty/events' : '/student';
}

export default function ProtectedRoute({ role, children }) {
  const { token, user, checkingSession } = useAuth();
  const location = useLocation();

  if (checkingSession) return <LoadingState label="Restoring your session…" />;
  if (!token || !user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (user.role !== role) return <Navigate to={homeForRole(user.role)} replace />;
  return children;
}
