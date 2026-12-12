import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

function StatCard({ value, label, color }) {
  return (
    <div className="stat-card">
      <div className="stat-value" style={color ? { color } : {}}>{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [notifCount, setNotifCount] = useState(0);

  const isReporter = user.role === 'student' || user.role === 'faculty';

  useEffect(() => {
    if (!isReporter) {
      axios.get('/api/analytics').then(r => setData(r.data)).catch(() => {});
    }
    axios.get('/api/complaints').then(r => setComplaints(r.data)).catch(() => {});
    axios.get('/api/notifications').then(r => setNotifCount(r.data.filter(n => !n.isRead).length)).catch(() => {});
  }, [isReporter]);

  const recentComplaints = complaints.slice(0, 6);
  const overdueList = complaints.filter(c => c.isOverdue);

  const statusBadge = s => {
    const m = { 'Submitted': 'badge-submitted', 'In Progress': 'badge-inprogress', 'Resolved': 'badge-resolved' };
    return <span className={`badge ${m[s] || 'badge-submitted'}`}>{s}</span>;
  };

  const priorityBadge = p => {
    const m = { 'High': 'badge-high', 'Medium': 'badge-medium', 'Low': 'badge-low' };
    return <span className={`badge ${m[p] || 'badge-medium'}`}>{p}</span>;
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-title">👋 Welcome, {user.name}!</div>
        <div className="page-subtitle">
          {isReporter
            ? 'Report campus facility issues in seconds — AI handles classification and routing.'
            : 'Monitor campus queues, resolve complaints, and track AI performance.'}
          {notifCount > 0 && (
            <span style={{ marginLeft: 12, color: 'var(--danger)', fontWeight: 600 }}>
              🔔 {notifCount} unread alert{notifCount > 1 ? 's' : ''}
            </span>
          )}
        </div>
      </div>

      {/* Overdue Alert Banner for Staff/Admin */}
      {!isReporter && overdueList.length > 0 && (
        <div className="alert alert-warning" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <span>
            ⏰ <strong>{overdueList.length} overdue complaint{overdueList.length > 1 ? 's' : ''}</strong> require immediate attention!
          </span>
          <button className="btn btn-sm btn-primary" onClick={() => navigate('/admin/complaints')}>
            Review Queue →
          </button>
        </div>
      )}

      {/* Stats */}
      {!isReporter && data && (
        <div className="stats-grid">
          <StatCard value={data.total} label="Total Complaints" />
          <StatCard value={data.byStatus?.Submitted || 0} label="Pending (Submitted)" color="var(--gray-600)" />
          <StatCard value={data.byStatus?.['In Progress'] || 0} label="In Progress" color="var(--warning)" />
          <StatCard value={data.byStatus?.Resolved || 0} label="Resolved" color="var(--success)" />
          <StatCard value={data.overdueCount || 0} label="Overdue Alerts" color="var(--danger)" />
          <StatCard value={`${data.aiRoutingAccuracy ?? 100}%`} label="AI Routing Accuracy" color="var(--indigo)" />
          <StatCard value={data.avgRating ? `${data.avgRating}/5` : '–'} label="Avg Rating" color="var(--warning)" />
        </div>
      )}

      {isReporter && (
        <div className="stats-grid" style={{ maxWidth: 680 }}>
          <StatCard value={complaints.length} label="Total Filed" />
          <StatCard value={complaints.filter(c => c.status === 'Submitted').length} label="Submitted" color="var(--gray-600)" />
          <StatCard value={complaints.filter(c => c.status === 'In Progress').length} label="In Progress" color="var(--warning)" />
          <StatCard value={complaints.filter(c => c.status === 'Resolved').length} label="Resolved" color="var(--success)" />
        </div>
      )}

      {/* Quick Actions */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 22, flexWrap: 'wrap' }}>
        {isReporter ? (
          <>
            <button className="btn btn-primary" onClick={() => navigate('/new-complaint')}>
              ➕ File New Complaint
            </button>
            <button className="btn btn-secondary" onClick={() => navigate('/my-complaints')}>
              📋 My Complaint History
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-primary" onClick={() => navigate('/admin/complaints')}>
              📋 Manage Queue
            </button>
            <button className="btn btn-indigo" onClick={() => navigate('/ai-lab')}>
              🤖 AI Model Lab
            </button>
            <button className="btn btn-secondary" onClick={() => navigate('/analytics')}>
              📊 Analytics Dashboard
            </button>
          </>
        )}
        <button className="btn btn-secondary" onClick={() => navigate('/notifications')}>
          🔔 Notifications {notifCount > 0 && <span className="badge badge-high">{notifCount}</span>}
        </button>
      </div>

      {/* Recent complaints */}
      <div className="card">
        <div className="card-title">
          <span>{isReporter ? '📋 My Recent Complaints' : '📋 Recent Campus Queue'}</span>
          <button
            className="btn btn-sm btn-secondary"
            onClick={() => navigate(isReporter ? '/my-complaints' : '/admin/complaints')}
          >
            View All →
          </button>
        </div>
        {recentComplaints.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📭</div>
            <div className="empty-title">No complaints yet</div>
            <div className="empty-desc">
              {isReporter ? 'File your first complaint to test AI auto-routing.' : 'No complaints in your queue.'}
            </div>
            {isReporter && (
              <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => navigate('/new-complaint')}>
                ➕ File a Complaint
              </button>
            )}
          </div>
        ) : (
          <div className="complaint-list">
            {recentComplaints.map(c => (
              <div key={c.id} className="complaint-card" onClick={() => navigate(`/complaints/${c.id}`)}>
                <div className="complaint-card-header">
                  <div style={{ flex: 1 }}>
                    <div className="complaint-id">#{c.id} · {c.userName}</div>
                    <div className="complaint-desc">
                      {c.description.length > 110 ? c.description.slice(0, 110) + '…' : c.description}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end' }}>
                    {statusBadge(c.status)}
                    {priorityBadge(c.priority)}
                  </div>
                </div>
                <div className="complaint-meta">
                  <span className="badge badge-ai">🤖 {c.category}</span>
                  <span className="complaint-location">📍 {c.locationName}</span>
                  <span className="complaint-location">🏢 {c.departmentName}</span>
                  <span className="complaint-location">🕒 {new Date(c.createdAt).toLocaleDateString('en-IN')}</span>
                  {c.isOverdue && <span className="badge badge-overdue">⏰ Overdue</span>}
                  {c.needsManualRouting && <span className="badge badge-manual">⚠ Manual Review</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
