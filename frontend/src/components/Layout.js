import React, { useEffect, useState } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

const NAV_REPORTER = [
  { path: '/', icon: '🏠', label: 'Dashboard' },
  { path: '/new-complaint', icon: '➕', label: 'New Complaint' },
  { path: '/my-complaints', icon: '📋', label: 'My Complaints' },
  { path: '/notifications', icon: '🔔', label: 'Notifications', hasBadge: true },
];

const NAV_STAFF_ADMIN = [
  { path: '/', icon: '🏠', label: 'Dashboard' },
  { path: '/admin/complaints', icon: '📋', label: 'Complaint Queue' },
  { path: '/analytics', icon: '📊', label: 'Analytics' },
  { path: '/ai-lab', icon: '🤖', label: 'AI Model Lab' },
  { path: '/notifications', icon: '🔔', label: 'Notifications', hasBadge: true },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [sysHealth, setSysHealth] = useState({ ai: 'checking', db: 'SQLite' });

  const isReporter = user?.role === 'student' || user?.role === 'faculty';
  const navLinks = isReporter ? NAV_REPORTER : NAV_STAFF_ADMIN;

  useEffect(() => {
    const refresh = () => {
      axios.get('/api/notifications')
        .then(r => setUnread(r.data.filter(n => !n.isRead).length))
        .catch(() => {});
      axios.get('/health')
        .then(r => setSysHealth({ ai: r.data.aiService === 'ok' ? 'online' : 'offline', db: 'SQLite' }))
        .catch(() => setSysHealth({ ai: 'offline', db: 'offline' }));
    };
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, [location.pathname]);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <h1>🎓 CampusFix</h1>
          <span>AI Campus Service Portal</span>
        </div>

        <nav className="nav-links">
          {navLinks.map(link => (
            <button
              key={link.path}
              className={`nav-link ${location.pathname === link.path ? 'active' : ''}`}
              onClick={() => navigate(link.path)}
            >
              <span className="nav-link-left">
                <span className="nav-icon">{link.icon}</span>
                <span className="nav-link-text">{link.label}</span>
              </span>
              {link.hasBadge && unread > 0 && (
                <span className="badge badge-high">{unread}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-status">
          <div className="status-pill">
            <span className={`dot ${sysHealth.ai === 'online' ? 'dot-green' : 'dot-red'}`} />
            <span>AI Engine: <strong>{sysHealth.ai === 'online' ? 'Online' : 'Offline Fallback'}</strong></span>
          </div>
          <div className="status-pill">
            <span className="dot dot-green" />
            <span>DB: <strong>{sysHealth.db}</strong></span>
          </div>
        </div>

        <div className="sidebar-footer">
          <div className="user-badge">
            <div className="user-avatar">{user?.name?.[0]?.toUpperCase()}</div>
            <div className="user-info">
              <div className="user-name">{user?.name}</div>
              <div className="user-role">{user?.role}{user?.rollNo ? ` · ${user.rollNo}` : ''}</div>
            </div>
            <button onClick={logout} className="btn btn-sm btn-secondary" title="Logout">⬅</button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
