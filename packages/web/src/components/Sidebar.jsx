import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, BookOpen, Mic, LogOut, Settings } from 'lucide-react';
import { supabase } from '../supabase';

const Sidebar = ({ user }) => {
  const navigate = useNavigate();

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  return (
    <aside style={{ 
      width: '260px', 
      background: 'var(--bg-surface)', 
      borderRight: '1px solid var(--border-light)',
      display: 'flex',
      flexDirection: 'column',
      padding: '24px 16px'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '0 8px', marginBottom: '40px' }}>
        <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: 'var(--accent-emerald)', boxShadow: '0 0 10px var(--accent-emerald)' }}></div>
        <span style={{ fontSize: '20px', fontWeight: 'bold', letterSpacing: '0.5px' }}>CloseIQ</span>
      </div>

      <nav style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <NavLink to="/dashboard" className={({ isActive }) => `sidebar-nav-item ${isActive ? 'active' : ''}`}>
          <LayoutDashboard size={20} />
          <span style={{ fontSize: '15px', fontWeight: '500' }}>Dashboard</span>
        </NavLink>
        
        <NavLink to="/playbooks" className={({ isActive }) => `sidebar-nav-item ${isActive ? 'active' : ''}`}>
          <BookOpen size={20} />
          <span style={{ fontSize: '15px', fontWeight: '500' }}>Playbook Studio</span>
        </NavLink>
        
        <NavLink to="/roleplay" className={({ isActive }) => `sidebar-nav-item ${isActive ? 'active' : ''}`}>
          <Mic size={20} />
          <span style={{ fontSize: '15px', fontWeight: '500' }}>Roleplay Training</span>
        </NavLink>
      </nav>

      <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '24px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <div className="sidebar-nav-item" style={{ cursor: 'default' }}>
          <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'var(--accent-purple)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 'bold', fontSize: '14px' }}>
            {user?.email?.charAt(0).toUpperCase() || 'U'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <span style={{ fontSize: '14px', fontWeight: '500', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{user?.email}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Sales Representative</span>
          </div>
        </div>

        <button onClick={handleLogout} className="sidebar-nav-item" style={{ background: 'transparent', border: 'none', width: '100%', textAlign: 'left', marginTop: '8px' }}>
          <LogOut size={18} />
          <span style={{ fontSize: '14px', fontWeight: '500' }}>Sign Out</span>
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
