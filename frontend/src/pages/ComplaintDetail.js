import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const STEPS = ['Submitted', 'In Progress', 'Resolved'];
const AI_CATEGORIES = [
  'Wi-Fi / Network',
  'AC / Cooling',
  'Projector / AV',
  'Cleanliness',
  'Electrical',
  'Furniture',
  'Water / Plumbing',
  'Other',
];

function StatusStepper({ status }) {
  const idx = STEPS.indexOf(status);
  return (
    <div className="status-steps">
      {STEPS.map((s, i) => (
        <div key={s} className={`step ${i < idx ? 'done' : i === idx ? 'active' : ''}`}>
          <div className="step-dot">{i < idx ? '✓' : i === idx ? '●' : '○'}</div>
          <div className="step-label">{s}</div>
        </div>
      ))}
    </div>
  );
}

function FeedbackForm({ complaintId, existing, onDone }) {
  const [rating, setRating] = useState(existing?.rating || 0);
  const [comment, setComment] = useState(existing?.comment || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const sentimentClass = lbl => (lbl === 'Positive' ? 'badge-positive' : lbl === 'Negative' ? 'badge-negative' : 'badge-neutral');

  if (existing) {
    return (
      <div className="card" style={{ marginTop: 16, background: 'var(--gray-50)' }}>
        <div className="card-title">
          <span>⭐ Submitted Feedback</span>
          {existing.sentimentLabel && (
            <span className={`badge ${sentimentClass(existing.sentimentLabel)}`}>
              🤖 AI Sentiment: {existing.sentimentLabel} ({existing.sentimentScore})
            </span>
          )}
        </div>
        <div className="stars">
          {[1, 2, 3, 4, 5].map(i => (
            <span key={i} className="star-btn" style={{ color: i <= existing.rating ? '#f59e0b' : 'var(--gray-200)', fontSize: '1.5rem' }}>★</span>
          ))}
        </div>
        {existing.comment && <p style={{ marginTop: 8, fontSize: '0.875rem', color: 'var(--gray-600)' }}>{existing.comment}</p>}
      </div>
    );
  }

  const submit = async () => {
    if (!rating) { setError('Please select a star rating'); return; }
    setLoading(true);
    setError('');
    try {
      const r = await axios.post(`/api/complaints/${complaintId}/feedback`, { rating, comment });
      onDone(r.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Error submitting feedback');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="card-title">⭐ Rate the Resolution</div>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="stars" style={{ marginBottom: 12 }}>
        {[1, 2, 3, 4, 5].map(i => (
          <button key={i} type="button" className={`star-btn ${i <= rating ? 'filled' : ''}`} onClick={() => setRating(i)}>★</button>
        ))}
      </div>
      <div className="form-group">
        <label className="form-label">Comment (optional — analyzed by AI Sentiment Engine)</label>
        <textarea className="form-control" value={comment} onChange={e => setComment(e.target.value)} rows={2} placeholder="How quickly and effectively was the issue fixed?" />
      </div>
      <button className="btn btn-primary" onClick={submit} disabled={loading}>
        {loading ? <><span className="spinner" /> Submitting…</> : 'Submit Feedback'}
      </button>
    </div>
  );
}

export default function ComplaintDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [statusError, setStatusError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [assignForm, setAssignForm] = useState({ departmentId: '', priority: '', category: '' });
  const [assignSuccess, setAssignSuccess] = useState('');

  const isReporter = user.role === 'student' || user.role === 'faculty';

  const loadComplaint = () => {
    axios.get(`/api/complaints/${id}`)
      .then(r => {
        setComplaint(r.data);
        setFeedback(r.data.feedback);
      })
      .catch(() => setError('Complaint not found or access denied'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadComplaint();
    if (user.role === 'admin') {
      axios.get('/api/departments').then(r => setDepartments(r.data)).catch(() => {});
    }
  }, [id, user]);

  const updateStatus = async newStatus => {
    setStatusLoading(true);
    setStatusError('');
    try {
      await axios.patch(`/api/complaints/${id}/status`, { status: newStatus, note: statusNote });
      setStatusNote('');
      loadComplaint();
    } catch (err) {
      setStatusError(err.response?.data?.error || 'Failed to update status');
    } finally {
      setStatusLoading(false);
    }
  };

  const assign = async () => {
    setAssignSuccess('');
    setStatusError('');
    try {
      await axios.patch(`/api/complaints/${id}/assign`, assignForm);
      setAssignSuccess('Override applied! Category corrections are logged for AI retraining.');
      setAssignForm({ departmentId: '', priority: '', category: '' });
      loadComplaint();
    } catch (err) {
      setStatusError(err.response?.data?.error || 'Failed to assign');
    }
  };

  if (loading) return <div className="loading-center"><span className="spinner" /> Loading…</div>;
  if (error) return <div className="card"><div className="alert alert-error">{error}</div></div>;
  if (!complaint) return null;

  const c = complaint;
  const priorityColor = { High: '#dc2626', Medium: '#d97706', Low: '#16a34a' };
  const nextStatus = { 'Submitted': 'In Progress', 'In Progress': 'Resolved' };
  const statusBadge = s => {
    const m = { 'Submitted': 'badge-submitted', 'In Progress': 'badge-inprogress', 'Resolved': 'badge-resolved' };
    return <span className={`badge ${m[s]}`}>{s}</span>;
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <button className="btn btn-secondary btn-sm" onClick={() => navigate(-1)}>← Back</button>
        <div>
          <div className="page-title">
            Complaint #{c.id} {c.isOverdue && <span className="badge badge-overdue">⏰ Overdue</span>}
          </div>
          <div className="page-subtitle">Filed on {new Date(c.createdAt).toLocaleString('en-IN')}</div>
        </div>
      </div>

      <div className="grid-2-1">
        {/* Left column */}
        <div>
          <div className="card">
            <div className="card-title">📝 Complaint Description</div>
            <p style={{ fontSize: '0.96rem', lineHeight: 1.7, color: 'var(--gray-800)' }}>{c.description}</p>

            {c.photoData && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--gray-400)', marginBottom: 6 }}>📷 Attached Photo Evidence</div>
                <img
                  src={c.photoData}
                  alt="Complaint evidence"
                  style={{ maxWidth: '100%', maxHeight: 280, borderRadius: 10, border: '1px solid var(--gray-200)' }}
                />
              </div>
            )}

            {c.duplicateOf && (
              <div className="alert alert-info" style={{ marginTop: 14 }}>
                🔗 Potential duplicate of <strong style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => navigate(`/complaints/${c.duplicateOf}`)}>#{c.duplicateOf}</strong>
              </div>
            )}

            <div style={{ marginTop: 22 }}>
              <div style={{ fontSize: '0.875rem', fontWeight: 600, marginBottom: 4 }}>Status Progress</div>
              <StatusStepper status={c.status} />
            </div>

            {/* Staff/admin status transition */}
            {(user.role === 'staff' || user.role === 'admin') && nextStatus[c.status] && (
              <div style={{ marginTop: 16, padding: 14, background: 'var(--gray-50)', borderRadius: 10, border: '1px solid var(--gray-200)' }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: 8 }}>👷 Update Workflow Status</div>
                {statusError && <div className="alert alert-error">{statusError}</div>}
                <div className="form-group" style={{ marginBottom: 10 }}>
                  <input
                    className="form-control"
                    placeholder="Add technician / resolution note (optional)…"
                    value={statusNote}
                    onChange={e => setStatusNote(e.target.value)}
                  />
                </div>
                <button
                  className="btn btn-success"
                  onClick={() => updateStatus(nextStatus[c.status])}
                  disabled={statusLoading}
                >
                  {statusLoading ? <><span className="spinner" /> Updating…</> : `✅ Move to ${nextStatus[c.status]}`}
                </button>
              </div>
            )}

            {/* Feedback (Student/Faculty when Resolved, or Read-only view for Staff/Admin if already rated) */}
            {c.status === 'Resolved' && (isReporter || feedback) && (
              <FeedbackForm complaintId={c.id} existing={feedback} onDone={fb => setFeedback(fb)} />
            )}
          </div>

          {/* Timeline */}
          <div className="card" style={{ marginTop: 20 }}>
            <div className="card-title">🕒 Audit & Status Timeline</div>
            {(c.history || []).map((h, i) => (
              <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: 14 }}>
                <div style={{
                  width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
                  background: h.status === 'Resolved' ? 'var(--success-light)' : h.status === 'In Progress' ? 'var(--warning-light)' : 'var(--gray-100)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.9rem'
                }}>
                  {h.status === 'Resolved' ? '✅' : h.status === 'In Progress' ? '⚙' : '📤'}
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {statusBadge(h.status)}
                    <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--gray-600)' }}>
                      by {h.updatedByName} ({h.updatedByRole})
                    </span>
                  </div>
                  {h.note && <div style={{ fontSize: '0.82rem', color: 'var(--gray-800)', marginTop: 3 }}>{h.note}</div>}
                  <div style={{ fontSize: '0.73rem', color: 'var(--gray-400)', marginTop: 2 }}>
                    {new Date(h.updatedAt).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right column */}
        <div>
          <div className="card">
            <div className="card-title">🤖 AI & Ticket Metadata</div>
            {[
              ['Status', statusBadge(c.status)],
              ['Priority', <span className="badge" style={{ background: priorityColor[c.priority] + '22', color: priorityColor[c.priority] }}>{c.priority}</span>],
              ['Category', <span className="badge badge-ai">{c.category}</span>],
              ...(c.complaintType ? [['Subcategory', `${c.complaintType} (${c.complaintScope === 'common' ? 'Common Area' : 'Room-Specific'})`]] : []),
              ['Department', c.departmentName],
              ['Location', c.locationName],
              ['Filed by', `${c.userName} (${c.userRole})`],
              ['AI Confidence', c.confidence ? `${Math.round(c.confidence * 100)}%` : 'Fallback'],
              ['Est. SLA', c.estimatedResolution],
            ].map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--gray-100)', fontSize: '0.84rem', gap: 8 }}>
                <span style={{ color: 'var(--gray-400)', fontWeight: 500 }}>{k}</span>
                <span style={{ fontWeight: 600, textAlign: 'right' }}>{v}</span>
              </div>
            ))}

            {c.priorityReason && (
              <div style={{ marginTop: 10, fontSize: '0.76rem', color: 'var(--gray-600)', background: 'var(--gray-50)', padding: 8, borderRadius: 6 }}>
                <strong>Priority Basis:</strong> {c.priorityReason}
              </div>
            )}

            {c.aiKeywords?.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: '0.74rem', color: 'var(--gray-400)', fontWeight: 600, marginBottom: 4 }}>Explainable AI Signals</div>
                <div className="chip-list">
                  {c.aiKeywords.map(k => <span key={k} className="xai-tag">{k}</span>)}
                </div>
              </div>
            )}

            {c.needsManualRouting && (
              <div className="alert alert-warning" style={{ marginTop: 12 }}>⚠ Flagged for manual admin routing</div>
            )}
          </div>

          {/* Admin assign / AI correction panel */}
          {user.role === 'admin' && (
            <div className="card" style={{ marginTop: 16 }}>
              <div className="card-title">🛡 Admin Override & AI Training</div>
              {assignSuccess && <div className="alert alert-success">{assignSuccess}</div>}
              <div className="form-group">
                <label className="form-label">Reassign Department</label>
                <select className="form-control" value={assignForm.departmentId} onChange={e => setAssignForm(f => ({ ...f, departmentId: e.target.value }))}>
                  <option value="">— Keep ({c.departmentName}) —</option>
                  {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Correct Category (feeds AI retraining)</label>
                <select className="form-control" value={assignForm.category} onChange={e => setAssignForm(f => ({ ...f, category: e.target.value }))}>
                  <option value="">— Keep ({c.category}) —</option>
                  {AI_CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Override Priority</label>
                <select className="form-control" value={assignForm.priority} onChange={e => setAssignForm(f => ({ ...f, priority: e.target.value }))}>
                  <option value="">— Keep ({c.priority}) —</option>
                  <option>High</option><option>Medium</option><option>Low</option>
                </select>
              </div>
              <button className="btn btn-primary btn-sm btn-block" onClick={assign}>Apply Override</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
