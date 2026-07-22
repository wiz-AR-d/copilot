import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { supabase } from './supabase';
import './App.css';

// Pages & Components
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Playbooks from './pages/Playbooks';
import Sidebar from './components/Sidebar';

const ProtectedRoute = ({ children, user }) => {
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  
  return (
    <div style={{ display: 'flex', height: '100vh', width: '100vw', overflow: 'hidden' }}>
      <Sidebar user={user} />
      <main style={{ flex: 1, overflowY: 'auto', background: 'var(--bg-primary)' }}>
        {children}
      </main>
    </div>
  );
};

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check active sessions and sets the user
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });

    // Listen for changes on auth state (log in, log out, etc.)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      // Notify content script about local auth changes
      window.postMessage({ type: 'CLOSEIQ_AUTH_CHANGE', session }, '*');
    });

    // Listen for updates from Chrome Extension content script
    const handleMessage = (event) => {
      if (event.source !== window) return;
      if (event.data && event.data.type === 'CLOSEIQ_AUTH_SYNC_FROM_EXTENSION') {
        const extSession = event.data.session;
        supabase.auth.getSession().then(({ data: { session } }) => {
          const localToken = session?.access_token;
          const extToken = extSession?.access_token;
          
          if (localToken !== extToken) {
            console.log("[CloseIQ Web] Session sync triggered from Extension. Local:", localToken ? "Active" : "None", "Extension:", extToken ? "Active" : "None");
            if (extSession) {
              supabase.auth.setSession({
                access_token: extSession.access_token,
                refresh_token: extSession.refresh_token
              }).then(() => {
                // Force state reload
                window.location.reload();
              });
            } else {
              supabase.auth.signOut().then(() => {
                window.location.reload();
              });
            }
          }
        });
      }
    };

    window.addEventListener('message', handleMessage);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: 'var(--bg-primary)' }}>
        <div style={{ width: '40px', height: '40px', border: '3px solid rgba(168, 85, 247, 0.2)', borderTopColor: '#a855f7', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <Login />} />
        
        <Route path="/dashboard" element={
          <ProtectedRoute user={user}>
            <Dashboard user={user} />
          </ProtectedRoute>
        } />

        <Route path="/playbooks" element={
          <ProtectedRoute user={user}>
            <Playbooks user={user} />
          </ProtectedRoute>
        } />

        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
