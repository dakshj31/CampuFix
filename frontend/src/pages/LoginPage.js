import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  { icon: '🧑‍🎓', label: 'Student', sub: 'Report & track issues', email: 'student@kiet.edu', pw: 'student123' },
  { icon: '👩‍🏫', label: 'Faculty', sub: 'Classroom & lab issues', email: 'faculty@kiet.edu', pw: 'faculty123' },
  { icon: '💻', label: 'IT Staff', sub: 'Wi-Fi & Projector queue', email: 'staff@kiet.edu', pw: 'staff123' },
  { icon: '🔧', label: 'Maintenance', sub: 'AC, Power & Plumbing', email: 'maintenance@kiet.edu', pw: 'staff123' },
  { icon: '🛡', label: 'Admin', sub: 'Full control & AI Lab', email: 'admin@kiet.edu', pw: 'admin123' },
];

export default function LoginPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('login');
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'student',
    rollNo: '',
    departmentId: 'dept-1',
  });

  const handle = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async e => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (tab === 'login') {
        await login(form.email, form.password);
      } else {
        await register({
          name: form.name,
          email: form.email,
          password: form.password,
          role: form.role,
          rollNo: form.rollNo,
          departmentId: form.role === 'staff' ? form.departmentId : null,
        });
      }
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Invalid credentials or server unreachable');
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (email, pw) => {
    setForm(f => ({ ...f, email, password: pw }));
    setError('');
    setLoading(true);
    try {
      await login(email, pw);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Quick login failed — check backend server');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-shell">
        {/* Left Hero Panel */}
        <section className="auth-hero">
          <div>
            <div className="auth-univ-pill">
              <span>🎓 KIET University · MCA</span>
              <span>•</span>
              <span>AI Fundamentals Project</span>
            </div>

            <h1 className="auth-hero-title">
              Report it once.<br />
              <span>AI handles the rest.</span>
            </h1>

            <p className="auth-hero-desc">
              CampusFix transforms scattered campus complaints into an intelligent, trackable service workflow—powered by Scikit-Learn NLP, Explainable AI, and automated department routing.
            </p>

            <div className="auth-feature-grid">
              <div className="auth-feature-card">
                <strong>🤖 Scikit-Learn NLP</strong>
                <span>91.8% accuracy classifying 7 campus categories with TF-IDF + XAI signals.</span>
              </div>
              <div className="auth-feature-card">
                <strong>⚡ Auto Prioritization</strong>
                <span>Detects exam & safety hazards like sparking wires or water leaks instantly.</span>
              </div>
              <div className="auth-feature-card">
                <strong>🔁 Duplicate Detector</strong>
                <span>Cosine similarity warns students when an identical issue is already open.</span>
              </div>
              <div className="auth-feature-card">
                <strong>📊 Live Analytics & AI Lab</strong>
                <span>Confusion matrix, sentiment insights, and admin retraining loop.</span>
              </div>
            </div>

            <div className="auth-pipeline">
              <span>📝 Submit</span>
              <span>→</span>
              <span>🧠 AI Classify</span>
              <span>→</span>
              <span>🏢 Auto-Route</span>
              <span>→</span>
              <span>✅ Resolve</span>
              <span>→</span>
              <span>⭐ Rate</span>
            </div>
          </div>

          <div className="auth-team-footer">
            <strong>Team CampusFix:</strong> Ayush Malik (Lead) · Dhruv Kumar Singh · Daksh Joshi · Honey Choudhary
          </div>
        </section>

        {/* Right Auth Form Panel */}
        <section className="auth-box">
          <div className="auth-logo">
            <h2>{tab === 'login' ? 'Welcome back 👋' : 'Create your account'}</h2>
            <p>
              {tab === 'login'
                ? 'Sign in to CampusFix or pick a 1-click demo role below'
                : 'Register as a student, faculty, staff member, or admin'}
            </p>
          </div>

          <div className="auth-segmented">
            <button
              type="button"
              className={`auth-seg-btn ${tab === 'login' ? 'active' : ''}`}
              onClick={() => { setTab('login'); setError(''); }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`auth-seg-btn ${tab === 'register' ? 'active' : ''}`}
              onClick={() => { setTab('register'); setError(''); }}
            >
              Create Account
            </button>
          </div>

          {error && <div className="alert alert-error">⚠ {error}</div>}

          <form onSubmit={submit}>
            {tab === 'register' && (
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input
                  name="name"
                  className="form-control"
                  value={form.name}
                  onChange={handle}
                  required
                  placeholder="e.g. Ayush Malik"
                />
              </div>
            )}

            <div className="form-group">
              <label className="form-label">College Email</label>
              <input
                name="email"
                type="email"
                className="form-control"
                value={form.email}
                onChange={handle}
                required
                placeholder="student@kiet.edu"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Password</label>
              <div className="pw-wrap">
                <input
                  name="password"
                  type={showPw ? 'text' : 'password'}
                  className="form-control"
                  style={{ paddingRight: 40 }}
                  value={form.password}
                  onChange={handle}
                  required
                  minLength={6}
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  className="pw-toggle"
                  onClick={() => setShowPw(v => !v)}
                  title={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? '🙈' : '👁'}
                </button>
              </div>
            </div>

            {tab === 'register' && (
              <>
                <div className="grid-2" style={{ gap: 12 }}>
                  <div className="form-group">
                    <label className="form-label">Role</label>
                    <select name="role" className="form-control" value={form.role} onChange={handle}>
                      <option value="student">Student</option>
                      <option value="faculty">Faculty</option>
                      <option value="staff">Staff</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Roll No / ID</label>
                    <input
                      name="rollNo"
                      className="form-control"
                      value={form.rollNo}
                      onChange={handle}
                      placeholder="2628mca0208"
                    />
                  </div>
                </div>
                {form.role === 'staff' && (
                  <div className="form-group">
                    <label className="form-label">Assigned Department</label>
                    <select name="departmentId" className="form-control" value={form.departmentId} onChange={handle}>
                      <option value="dept-1">IT Department</option>
                      <option value="dept-2">Maintenance</option>
                      <option value="dept-3">Administration</option>
                    </select>
                  </div>
                )}
              </>
            )}

            <button type="submit" className="btn btn-primary btn-block" style={{ padding: '11px 18px' }} disabled={loading}>
              {loading ? <><span className="spinner" /> Signing in…</> : tab === 'login' ? '🔑 Sign In to CampusFix' : '✅ Create Account'}
            </button>
          </form>

          {tab === 'login' && (
            <div style={{ marginTop: 20, padding: 14, background: 'var(--gray-50)', borderRadius: 12, border: '1px solid var(--gray-200)' }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--gray-600)', marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}>
                <span>⚡ 1-Click Demo Login</span>
                <span style={{ color: 'var(--gray-400)', fontWeight: 500 }}>Instant access</span>
              </div>
              <div className="demo-grid">
                {DEMO_ACCOUNTS.map((d, idx) => (
                  <button
                    key={d.email}
                    type="button"
                    disabled={loading}
                    onClick={() => quickLogin(d.email, d.pw)}
                    className="demo-btn"
                    style={idx === DEMO_ACCOUNTS.length - 1 ? { gridColumn: '1 / -1' } : {}}
                  >
                    <span className="demo-btn-icon">{d.icon}</span>
                    <span>
                      <span className="demo-btn-title">{d.label}</span>
                      <span className="demo-btn-sub">{d.sub}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
