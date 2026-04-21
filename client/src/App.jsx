import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';

// Pages
import Landing from './pages/Landing';
import Auth from './pages/Auth';
import Platform from './pages/Platform';
import Features from './pages/Features';
import Developers from './pages/Developers';
import HRDashboard from './pages/HRDashboard';
import EmployeePortal from './pages/EmployeePortal';

function ProtectedRoute({ children, role }) {
  const { user, loading } = useAuth();
  if (loading) return <div>Loading...</div>;
  if (!user) return <Navigate to="/auth" replace />;
  if (role && user.role !== role) return <Navigate to={user.role === 'hr' ? '/hr' : '/employee'} replace />;
  return children;
}

function App() {
  return (
    <AuthProvider>
      <Routes>
        {/* Landing page is the home/root */}
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Landing />} />
        
        {/* Auth / Sign-in */}
        <Route path="/auth" element={<Auth />} />
        
        {/* Landing pages */}
        <Route path="/platform" element={<Platform />} />
        <Route path="/features" element={<Features />} />
        <Route path="/developers" element={<Developers />} />

        {/* Dashboards */}
        <Route 
          path="/hr/*" 
          element={
            <ProtectedRoute role="hr">
              <HRDashboard />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/employee/*" 
          element={
            <ProtectedRoute role="employee">
              <EmployeePortal />
            </ProtectedRoute>
          } 
        />
      </Routes>
    </AuthProvider>
  );
}

export default App;
