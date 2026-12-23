import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import Login from './pages/Login';
import Register from './pages/Register';
import Home from './pages/Home';
import Course from './pages/Course';
import TaskDetail from './pages/TaskDetail';
import AttendanceLive from './pages/AttendanceLive';
import Scan from './pages/Scan';
import Profile from './pages/Profile';
import Admin from './pages/Admin';
import AnnouncementsPage from './pages/AnnouncementsPage';
import Guide from './pages/Guide';
import KvkkPage from './pages/KvkkPage';
import Onboarding, { needsOnboarding } from './pages/Onboarding';

function RequireAdmin({ children }) {
  const { user } = useAuth();
  return user?.role === 'admin' ? children : <Navigate to="/" replace />;
}

/** Rol bazlı giriş sayfası: yönetici panele, hoca ve öğrenci kendi ders listesine */
function Landing() {
  const { user } = useAuth();
  return user.role === 'admin' ? <Navigate to="/admin" replace /> : <Home />;
}

function RequireAuth({ children }) {
  const { user } = useAuth();
  const loc = useLocation();
  if (user === undefined) return <Spinner className="py-32" />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (needsOnboarding(user)) return <Onboarding />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/kvkk" element={<KvkkPage />} />
      <Route path="/kilavuz" element={<Guide />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Landing />} />
        <Route path="courses" element={<Home />} />
        <Route
          path="admin"
          element={
            <RequireAdmin>
              <Admin />
            </RequireAdmin>
          }
        />
        <Route path="courses/:courseId" element={<Course />} />
        <Route path="courses/:courseId/tasks/:taskId" element={<TaskDetail />} />
        <Route path="attendance/:sessionId" element={<AttendanceLive />} />
        <Route path="announcements" element={<AnnouncementsPage />} />
        <Route path="scan" element={<Scan />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
