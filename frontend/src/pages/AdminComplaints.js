import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const PRIORITIES = { High: 'badge-high', Medium: 'badge-medium', Low: 'badge-low' };
const STATUSES = { 'Submitted': 'badge-submitted', 'In Progress': 'badge-inprogress', 'Resolved': 'badge-resolved' };

export default function AdminComplaints() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState(user.role === 'staff' ? 'dept' : 'all');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterPriority, setFilterPriority] = useState('All');
  const [filterCategory, setFilterCategory] = useState('All');
  const [filterBuilding, setFilterBuilding] = useState('All');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [onlyManual, setOnlyManual] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setLoading(true);
    axios.get(`/api/complaints${scope === 'all' ? '?scope=all' : ''}`)
      .then(r => setComplaints(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [scope]);

  const categories = ['All', ...new Set(complaints.map(c => c.category))];
  const buildings = ['All', ...new Set(complaints.map(c => c.building).filter(Boolean))];
  const filtered = complaints.filter(c => {
    if (filterStatus !== 'All' && c.status !== filterStatus) return false;
    if (filterPriority !== 'All' && c.priority !== filterPriority) return false;
    if (filterCategory !== 'All' && c.category !== filterCategory) return false;
    if (filterBuilding !== 'All' && c.building !== filterBuilding) return false;
    if (onlyOverdue && !c.isOverdue) return false;
    if (onlyManual && !c.needsManualRouting) return false;
    if (
      search &&
      !c.description.toLowerCase().includes(search.toLowerCase()) &&
      !c.id.toLowerCase().includes(search.toLowerCase()) &&
      !c.userName.toLowerCase().includes(search.toLowerCase()) &&
      !c.locationName.toLowerCase().includes(search.toLowerCase())
    ) return false;
    return true;
  });

  const exportCsv = () => {
    const headers = ['ID', 'Subcategory', 'Description', 'Category', 'Priority', 'Status', 'Department', 'Building', 'Floor', 'RoomNumber', 'Location', 'Reporter', 'Confidence', 'CreatedAt'];
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map(c => [
      c.id, c.complaintType, c.description, c.category, c.priority, c.status, c.departmentName, c.building, c.floor, c.roomNumber || '', c.locationName, c.userName, c.confidence, c.createdAt
    ].map(esc).join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `campusfix-complaints-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="page-title">📋 Complaint Management Queue</div>
          <div className="page-subtitle">
            {filtered.length} of {complaints.length} complaints shown
            {user.role === 'staff' && (scope === 'dept' ? ' (My Department Queue)' : ' (All Campus)')}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {user.role === 'staff' && (
            <button
              className="btn btn-sm btn-secondary"
              onClick={() => setScope(s => (s === 'dept' ? 'all' : 'dept'))}
            >
              {scope === 'dept' ? '🌐 Show All Campus' : '🏢 Show My Dept Only'}
            </button>
          )}
          <button className="btn btn-sm btn-primary" onClick={exportCsv} disabled={filtered.length === 0}>
            📥 Export CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: 20, padding: 16 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="form-control"
            placeholder="🔍 Search ID, text, or student…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ maxWidth: 230 }}
          />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {['All', 'Submitted', 'In Progress', 'Resolved'].map(s => (
              <button
                key={s}
                onClick={() => setFilterStatus(s)}
                className={`btn btn-sm ${filterStatus === s ? 'btn-primary' : 'btn-secondary'}`}
              >
                {s}
              </button>
            ))}
          </div>
          <select className="form-control" value={filterPriority} onChange={e => setFilterPriority(e.target.value)} style={{ maxWidth: 135 }}>
            {['All', 'High', 'Medium', 'Low'].map(p => <option key={p} value={p}>{p === 'All' ? 'All Priorities' : p}</option>)}
          </select>
          <select className="form-control" value={filterCategory} onChange={e => setFilterCategory(e.target.value)} style={{ maxWidth: 175 }}>
            {categories.map(c => <option key={c} value={c}>{c === 'All' ? 'All Categories' : c}</option>)}
          </select>
          <select className="form-control" value={filterBuilding} onChange={e => setFilterBuilding(e.target.value)} style={{ maxWidth: 165 }}>
            {buildings.map(b => <option key={b} value={b}>{b === 'All' ? 'All Buildings' : b}</option>)}
          </select>
          <button
            className={`btn btn-sm ${onlyOverdue ? 'btn-danger' : 'btn-secondary'}`}
            onClick={() => setOnlyOverdue(v => !v)}
          >
            ⏰ Overdue Only
          </button>
          <button
            className={`btn btn-sm ${onlyManual ? 'btn-indigo' : 'btn-secondary'}`}
            onClick={() => setOnlyManual(v => !v)}
          >
            ⚠ Manual Review
          </button>
        </div>
      </div>

      {loading ? (
        <div className="loading-center"><span className="spinner" /> Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">📭</div>
          <div className="empty-title">No complaints match your filters</div>
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Description</th>
                  <th>Category</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Department</th>
                  <th>Location</th>
                  <th>Filed by</th>
                  <th>Date</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <tr key={c.id}>
                    <td><code style={{ fontSize: '0.72rem' }}>{c.id}</code></td>
                    <td style={{ maxWidth: 240 }}>
                      <div style={{ fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 220 }}>
                        {c.description}
                      </div>
                      <div style={{ display: 'flex', gap: 4, marginTop: 3 }}>
                        {c.needsManualRouting && <span className="badge badge-manual">⚠ Manual</span>}
                        {c.isOverdue && <span className="badge badge-overdue">⏰ Overdue</span>}
                        {c.photoData && <span className="badge badge-submitted">📷</span>}
                      </div>
                    </td>
                    <td><span className="badge badge-ai">{c.category}</span></td>
                    <td><span className={`badge ${PRIORITIES[c.priority]}`}>{c.priority}</span></td>
                    <td><span className={`badge ${STATUSES[c.status]}`}>{c.status}</span></td>
                    <td style={{ fontSize: '0.8rem' }}>{c.departmentName}</td>
                    <td style={{ fontSize: '0.8rem' }}>{c.locationName}</td>
                    <td style={{ fontSize: '0.8rem' }}>{c.userName}</td>
                    <td style={{ fontSize: '0.75rem', color: 'var(--gray-400)', whiteSpace: 'nowrap' }}>
                      {new Date(c.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                    </td>
                    <td>
                      <button className="btn btn-sm btn-secondary" onClick={() => navigate(`/complaints/${c.id}`)}>Manage →</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
