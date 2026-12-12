import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

export default function MyComplaints() {
  const navigate = useNavigate();
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');

  useEffect(() => {
    axios.get('/api/complaints')
      .then(r => setComplaints(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const statuses = ['All', 'Submitted', 'In Progress', 'Resolved'];
  const filtered = complaints.filter(c => {
    if (filter !== 'All' && c.status !== filter) return false;
    if (search && !c.description.toLowerCase().includes(search.toLowerCase()) && !c.id.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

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
        <div className="page-title">📋 My Complaints & History</div>
        <div className="page-subtitle">{complaints.length} complaint{complaints.length !== 1 ? 's' : ''} filed</div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          className="form-control"
          placeholder="🔍 Search my complaints…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ maxWidth: 230 }}
        />
        {statuses.map(s => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`btn btn-sm ${filter === s ? 'btn-primary' : 'btn-secondary'}`}
          >
            {s} {s !== 'All' && `(${complaints.filter(c => c.status === s).length})`}
          </button>
        ))}
        <button className="btn btn-primary btn-sm" onClick={() => navigate('/new-complaint')} style={{ marginLeft: 'auto' }}>
          ➕ New Complaint
        </button>
      </div>

      {loading ? (
        <div className="loading-center"><span className="spinner" /> Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">📭</div>
          <div className="empty-title">No complaints found</div>
          <div className="empty-desc">{filter !== 'All' ? `No ${filter} complaints.` : 'File your first complaint to get started.'}</div>
          <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => navigate('/new-complaint')}>
            ➕ File a Complaint
          </button>
        </div>
      ) : (
        <div className="complaint-list">
          {filtered.map(c => (
            <div key={c.id} className="complaint-card" onClick={() => navigate(`/complaints/${c.id}`)}>
              <div className="complaint-card-header">
                <div style={{ flex: 1 }}>
                  <div className="complaint-id">#{c.id}</div>
                  <div className="complaint-desc">{c.description.length > 120 ? c.description.slice(0, 120) + '…' : c.description}</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end', flexShrink: 0 }}>
                  {statusBadge(c.status)}
                  {priorityBadge(c.priority)}
                </div>
              </div>
              <div className="complaint-meta">
                <span className="badge badge-ai">🤖 {c.category}</span>
                <span className="complaint-location">📍 {c.locationName}</span>
                <span className="complaint-location">🏢 {c.departmentName}</span>
                <span className="complaint-location">🕒 {new Date(c.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                {c.photoData && <span className="badge badge-submitted">📷 Photo</span>}
                {c.isOverdue && <span className="badge badge-overdue">⏰ Overdue</span>}
                {c.needsManualRouting && <span className="badge badge-manual">⚠ Manual Review</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
