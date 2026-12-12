import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { useAuth } from '../context/AuthContext';

export default function AILabPage() {
  const { user } = useAuth();
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [retrainMsg, setRetrainMsg] = useState('');

  // Interactive Sandbox
  const [testText, setTestText] = useState('Switchboard in Block B lab is sparking and smells burnt before exam');
  const [testLoc, setTestLoc] = useState('Block B – Electronics Lab');
  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);

  const loadMetrics = () => {
    setLoading(true);
    axios.get('/api/ai/metrics')
      .then(r => setInfo(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMetrics();
  }, []);

  const runSandbox = async e => {
    e.preventDefault();
    if (!testText.trim()) return;
    setTesting(true);
    try {
      const r = await axios.post('/api/ai/sandbox', { text: testText, location: testLoc });
      setTestResult(r.data);
    } catch (err) {
      setTestResult({ error: err.response?.data?.error || 'AI service offline' });
    } finally {
      setTesting(false);
    }
  };

  const retrainModel = async () => {
    setRetraining(true);
    setRetrainMsg('');
    try {
      const r = await axios.post('/api/ai/retrain');
      setRetrainMsg(
        `✅ Model retrained successfully! Applied ${r.data.appliedCorrections} new admin correction(s). Test Accuracy: ${Math.round((r.data.metrics?.test_accuracy || 0) * 1000) / 10}%`
      );
      loadMetrics();
    } catch (err) {
      setRetrainMsg(`⚠ ${err.response?.data?.error || 'Retraining failed'}`);
    } finally {
      setRetraining(false);
    }
  };

  if (loading) return <div className="loading-center"><span className="spinner" /> Loading AI Model Lab…</div>;

  const m = info?.metrics;
  const corrections = info?.corrections || [];
  const pendingCount = corrections.filter(c => !c.used_for_training).length;

  const comparisonChart = (m?.comparison || []).map(c => ({
    name: c.model.replace(' (Selected)', '').replace(' (Baseline)', ''),
    Accuracy: Math.round(c.accuracy * 1000) / 10,
    MacroF1: Math.round(c.macro_f1 * 1000) / 10,
  }));

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="page-title">🤖 AI Model Lab & Evaluation</div>
          <div className="page-subtitle">
            Scikit-Learn NLP Pipeline · TF-IDF (1-2 grams) + Logistic Regression · Human-in-the-Loop Retraining
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className={`badge ${info?.online ? 'badge-positive' : 'badge-negative'}`}>
            {info?.online ? '● AI Microservice Online (:5001)' : '● AI Microservice Offline'}
          </span>
          {user.role === 'admin' && (
            <button className="btn btn-indigo btn-sm" onClick={retrainModel} disabled={retraining || !info?.online}>
              {retraining ? <><span className="spinner" /> Retraining…</> : `🔄 Retrain AI Model (${pendingCount} new)`}
            </button>
          )}
        </div>
      </div>

      {retrainMsg && <div className="alert alert-info">{retrainMsg}</div>}

      {/* Top KPI Cards */}
      {m && (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value" style={{ color: 'var(--success)' }}>{Math.round(m.test_accuracy * 1000) / 10}%</div>
            <div className="stat-label">Test Accuracy (80/20 Split)</div>
          </div>
          <div className="stat-card">
            <div className="stat-value" style={{ color: 'var(--indigo)' }}>{Math.round(m.cv_5fold_mean * 1000) / 10}%</div>
            <div className="stat-label">5-Fold Cross-Validation</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{Math.round(m.test_macro_f1 * 1000) / 10}%</div>
            <div className="stat-label">Macro F1-Score</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{m.total_samples}</div>
            <div className="stat-label">Labeled Training Samples</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{m.vocabulary_size}</div>
            <div className="stat-label">TF-IDF N-Gram Features</div>
          </div>
        </div>
      )}

      {/* Interactive AI Sandbox */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-title">🧪 Live AI Classification Sandbox (Try any text)</div>
        <form onSubmit={runSandbox} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: '2 1 320px' }}>
            <label className="form-label">Test Complaint Description</label>
            <input className="form-control" value={testText} onChange={e => setTestText(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 200px' }}>
            <label className="form-label">Location Context</label>
            <input className="form-control" value={testLoc} onChange={e => setTestLoc(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={testing || !info?.online}>
            {testing ? <><span className="spinner" /> Running…</> : '⚡ Classify'}
          </button>
        </form>

        {testResult && !testResult.error && (
          <div className="ai-copilot-card" style={{ marginTop: 14 }}>
            <div className="ai-result">
              <div className="ai-result-item">
                <label>Category</label>
                <span className="val" style={{ color: 'var(--primary)' }}>{testResult.category}</span>
              </div>
              <div className="ai-result-item">
                <label>Priority</label>
                <span className="val">{testResult.priority}</span>
              </div>
              <div className="ai-result-item">
                <label>Department</label>
                <span className="val">{testResult.department}</span>
              </div>
              <div className="ai-result-item">
                <label>Confidence</label>
                <span className="val">{Math.round((testResult.confidence || 0) * 100)}%</span>
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.8rem', color: 'var(--gray-600)' }}>
              <strong>Priority Reason:</strong> {testResult.priority_reason} · <strong>SLA:</strong> {testResult.estimated_resolution}
            </div>
            {testResult.keywords?.length > 0 && (
              <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>XAI Features:</span>
                {testResult.keywords.map(k => <span key={k} className="xai-tag">{k}</span>)}
              </div>
            )}
          </div>
        )}
        {testResult?.error && <div className="alert alert-error" style={{ marginTop: 12 }}>{testResult.error}</div>}
      </div>

      {m && (
        <>
          <div className="grid-2" style={{ marginBottom: 20 }}>
            {/* Model Comparison */}
            <div className="card">
              <div className="card-title">⚖ Algorithm Comparison (Held-Out Test Set)</div>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={comparisonChart}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} unit="%" />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="Accuracy" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="MacroF1" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Per-category Metrics */}
            <div className="card">
              <div className="card-title">📈 Per-Category Evaluation Metrics</div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Precision</th>
                      <th>Recall</th>
                      <th>F1-Score</th>
                      <th>Support</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(m.per_category || []).map(row => (
                      <tr key={row.category}>
                        <td style={{ fontWeight: 600 }}>{row.category}</td>
                        <td>{Math.round(row.precision * 100)}%</td>
                        <td>{Math.round(row.recall * 100)}%</td>
                        <td><span className="badge badge-ai">{Math.round(row.f1 * 100)}%</span></td>
                        <td>{row.support}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Confusion Matrix */}
          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-title">🧩 Confusion Matrix (Rows = Actual · Columns = Predicted)</div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Actual \ Predicted</th>
                    {(m.categories || []).map(cat => (
                      <th key={cat} style={{ fontSize: '0.72rem', textAlign: 'center' }}>{cat.split(' ')[0]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(m.confusion_matrix || []).map((row, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 600, fontSize: '0.78rem' }}>{m.categories[i]}</td>
                      {row.map((val, j) => (
                        <td
                          key={j}
                          style={{
                            textAlign: 'center',
                            fontWeight: i === j ? 700 : 400,
                            background: i === j ? '#dcfce7' : val > 0 ? '#fee2e2' : 'transparent',
                            color: i === j ? '#15803d' : val > 0 ? '#b91c1c' : 'var(--gray-400)',
                          }}
                        >
                          {val}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Human-in-the-loop Corrections Log */}
      <div className="card">
        <div className="card-title">🔁 Human-in-the-Loop AI Corrections ({corrections.length} logged)</div>
        {corrections.length === 0 ? (
          <div className="empty-state" style={{ padding: 24 }}>
            No admin category overrides logged yet. When an admin corrects a complaint&apos;s AI category, it appears here for model retraining.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Complaint Text</th>
                  <th>AI Predicted</th>
                  <th>Admin Corrected</th>
                  <th>By</th>
                  <th>Training Status</th>
                </tr>
              </thead>
              <tbody>
                {corrections.map(c => (
                  <tr key={c.id}>
                    <td style={{ maxWidth: 320 }}>{c.text}</td>
                    <td><span className="badge badge-submitted">{c.original_category}</span></td>
                    <td><span className="badge badge-ai">{c.corrected_category}</span></td>
                    <td>{c.corrected_by_name}</td>
                    <td>
                      <span className={`badge ${c.used_for_training ? 'badge-positive' : 'badge-medium'}`}>
                        {c.used_for_training ? 'Trained ✓' : 'Pending Retrain'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
