import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AuthFrame from './components/AuthFrame.jsx';
import { useAuth } from './auth/AuthContext.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SignupPage from './pages/SignupPage.jsx';
import StudentHomePage from './pages/StudentHomePage.jsx';
import ScanPage from './pages/ScanPage.jsx';
import FacultyEventsPage from './pages/FacultyEventsPage.jsx';
import EventFormPage from './pages/EventFormPage.jsx';
import FacultyEventPage from './pages/FacultyEventPage.jsx';
import ProjectorPage from './pages/ProjectorPage.jsx';
import FacultyDashboardPage from './pages/FacultyDashboardPage.jsx';

function IndexRedirect() {
  const { token, user, checkingSession } = useAuth();
  if (checkingSession) return <div className="grid min-h-screen place-items-center text-muted">Restoring your session…</div>;
  return <Navigate to={token && user ? (user.role === 'faculty' ? '/faculty/events' : '/student') : '/login'} replace />;
}

export default function App() {
  return <Routes>
    <Route path="/" element={<IndexRedirect />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/signup" element={<SignupPage />} />
    <Route element={<ProtectedRoute role="student"><AppShell /></ProtectedRoute>}>
      <Route path="/student" element={<StudentHomePage />} />
      <Route path="/scan" element={<ScanPage />} />
    </Route>
    <Route element={<ProtectedRoute role="faculty"><AppShell /></ProtectedRoute>}>
      <Route path="/faculty/events" element={<FacultyEventsPage />} />
      <Route path="/faculty/events/new" element={<EventFormPage />} />
      <Route path="/faculty/events/:eventId/edit" element={<EventFormPage />} />
      <Route path="/faculty/events/:eventId" element={<FacultyEventPage />} />
      <Route path="/faculty/events/:eventId/projector" element={<ProjectorPage />} />
      <Route path="/faculty/events/:eventId/dashboard" element={<FacultyDashboardPage />} />
    </Route>
    <Route path="*" element={<IndexRedirect />} />
  </Routes>;
}
