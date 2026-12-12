import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

const DEFAULT_BUILDING_FLOORS = {
  'Block A': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'],
  'Block B': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'],
  'Block C': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor'],
  'Block D': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'],
  'Block E': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor'],
  'Block F': ['Ground Floor', 'First Floor', 'Second Floor'],
  'Block G': ['Ground Floor', 'First Floor', 'Second Floor'],
  'Block H': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor'],
  'CRPC Building': ['Ground Floor', 'First Floor', 'Second Floor'],
  'MBA Department': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor'],
  'MCA Department': ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor'],
  'Library': ['Ground Floor', 'First Floor', 'Second Floor'],
};

const DEFAULT_COMPLAINT_TYPES = [
  { id: 'room-fan', label: 'Classroom fan not working', scope: 'room', requiresRoom: true },
  { id: 'room-ac', label: 'AC not working', scope: 'room', requiresRoom: true },
  { id: 'room-projector', label: 'Projector not working', scope: 'room', requiresRoom: true },
  { id: 'room-lights', label: 'Classroom lights not working', scope: 'room', requiresRoom: true },
  { id: 'room-furniture', label: 'Broken benches or desks', scope: 'room', requiresRoom: true },
  { id: 'room-lab', label: 'Computer lab issues', scope: 'room', requiresRoom: true },
  { id: 'room-electrical', label: 'Classroom electrical issues', scope: 'room', requiresRoom: true },
  { id: 'room-cleanliness', label: 'Classroom cleanliness', scope: 'room', requiresRoom: true },
  { id: 'room-other', label: 'Other room-specific issue', scope: 'room', requiresRoom: true },
  { id: 'common-water-cooler', label: 'Water cooler not working', scope: 'common', requiresRoom: false },
  { id: 'common-washroom', label: 'Washroom issues', scope: 'common', requiresRoom: false },
  { id: 'common-corridor-clean', label: 'Corridor cleanliness', scope: 'common', requiresRoom: false },
  { id: 'common-drinking-water', label: 'Drinking water shortage', scope: 'common', requiresRoom: false },
  { id: 'common-corridor-lights', label: 'Corridor lighting', scope: 'common', requiresRoom: false },
  { id: 'common-staircase', label: 'Staircase maintenance', scope: 'common', requiresRoom: false },
  { id: 'common-dustbins', label: 'Common-area dustbins', scope: 'common', requiresRoom: false },
  { id: 'common-other', label: 'Other common-area issue', scope: 'common', requiresRoom: false },
];

const QUICK_TEMPLATES = [
  {
    label: '📶 Lab Wi-Fi (Room)',
    complaintType: 'Computer lab issues',
    building: 'Block A',
    floor: 'First Floor',
    roomNumber: 'Lab 3',
    text: 'Wi-Fi is not working in Lab 3 and we have a practical exam in an hour.',
  },
  {
    label: '❄ AC Issue (Room)',
    complaintType: 'AC not working',
    building: 'Block A',
    floor: 'Second Floor',
    roomNumber: '204',
    text: 'The AC in Room 204 is not cooling properly and the classroom is very hot.',
  },
  {
    label: '📽 Projector (Room)',
    complaintType: 'Projector not working',
    building: 'MCA Department',
    floor: 'First Floor',
    roomNumber: '105',
    text: 'Projector in Room 105 shows no display and speaker audio is silent.',
  },
  {
    label: '💧 Water Cooler (Common)',
    complaintType: 'Water cooler not working',
    building: 'Block B',
    floor: 'First Floor',
    roomNumber: '',
    text: 'Drinking water cooler is not working and tap is leaking on Block B First Floor.',
  },
  {
    label: '🧹 Washroom (Common)',
    complaintType: 'Washroom issues',
    building: 'Library',
    floor: 'Ground Floor',
    roomNumber: '',
    text: 'Washrooms on the Library ground floor are very dirty and smell bad.',
  },
  {
    label: '⚡ Corridor Light (Common)',
    complaintType: 'Corridor lighting',
    building: 'Block D',
    floor: 'Second Floor',
    roomNumber: '',
    text: 'Corridor lights are completely off and switchboard is sparking dangerously.',
  },
];

export default function NewComplaint() {
  const navigate = useNavigate();
  const [locationConfig, setLocationConfig] = useState({
    buildings: Object.keys(DEFAULT_BUILDING_FLOORS),
    buildingFloors: DEFAULT_BUILDING_FLOORS,
    complaintTypes: DEFAULT_COMPLAINT_TYPES,
  });

  const [form, setForm] = useState({
    complaintType: '',
    description: '',
    building: '',
    floor: '',
    roomNumber: '',
    photoData: '',
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPreview, setAiPreview] = useState(null);
  const [submitted, setSubmitted] = useState(null);
  const [submitError, setSubmitError] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const debounceRef = useRef(null);

  useEffect(() => {
    axios.get('/api/location-config')
      .then(r => {
        if (r.data?.buildings?.length) setLocationConfig(r.data);
      })
      .catch(() => {});
  }, []);

  const selectedTypeObj = locationConfig.complaintTypes.find(
    t => t.label === form.complaintType || t.id === form.complaintType
  );
  const requiresRoom = Boolean(selectedTypeObj?.requiresRoom);
  const availableFloors = form.building ? (locationConfig.buildingFloors[form.building] || []) : [];
  const showFloorField = Boolean(form.building);
  const showRoomField = Boolean(form.building && form.floor && requiresRoom);

  const roomTypes = locationConfig.complaintTypes.filter(t => t.requiresRoom);
  const commonTypes = locationConfig.complaintTypes.filter(t => !t.requiresRoom);

  // Live debounced AI Copilot preview
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!form.description.trim() || form.description.trim().length < 10) {
      setAiPreview(null);
      return;
    }
    debounceRef.current = setTimeout(() => {
      runAiPreview(form);
    }, 450);
    return () => clearTimeout(debounceRef.current);
  }, [form.description, form.complaintType, form.building, form.floor, form.roomNumber]);

  const runAiPreview = async currentForm => {
    setAiLoading(true);
    try {
      const res = await axios.post('/api/complaints/ai-preview', {
        description: currentForm.description,
        complaintType: currentForm.complaintType,
        building: currentForm.building,
        floor: currentForm.floor,
        roomNumber: currentForm.roomNumber,
      });
      setAiPreview(res.data);
    } catch {
      setAiPreview(null);
    } finally {
      setAiLoading(false);
    }
  };

  const handleComplaintTypeChange = e => {
    const val = e.target.value;
    // Reset room number whenever complaint type changes (and always clear for common-area)
    setForm(f => ({
      ...f,
      complaintType: val,
      roomNumber: '',
    }));
    setErrors(err => ({ ...err, complaintType: '', roomNumber: '' }));
  };

  const handleBuildingChange = e => {
    const val = e.target.value;
    // Reset dependent floor and room number whenever building changes
    setForm(f => ({
      ...f,
      building: val,
      floor: '',
      roomNumber: '',
    }));
    setErrors(err => ({ ...err, building: '', floor: '', roomNumber: '' }));
  };

  const handleFloorChange = e => {
    const val = e.target.value;
    setForm(f => ({
      ...f,
      floor: val,
      roomNumber: '',
    }));
    setErrors(err => ({ ...err, floor: '', roomNumber: '' }));
  };

  const handle = e => {
    const { name, value } = e.target;
    setForm(f => ({ ...f, [name]: value }));
    setErrors(err => ({ ...err, [name]: '' }));
  };

  const applyTemplate = tpl => {
    setForm(f => ({
      ...f,
      complaintType: tpl.complaintType,
      building: tpl.building,
      floor: tpl.floor,
      roomNumber: tpl.roomNumber || '',
      description: tpl.text,
    }));
    setErrors({});
  };

  const handlePhotoUpload = e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrors(err => ({ ...err, photo: 'Please select a valid image file (PNG/JPG)' }));
      return;
    }
    if (file.size > 1_800_000) {
      setErrors(err => ({ ...err, photo: 'Image must be under 1.8 MB' }));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm(f => ({ ...f, photoData: reader.result }));
      setErrors(err => ({ ...err, photo: '' }));
    };
    reader.readAsDataURL(file);
  };

  const toggleVoiceInput = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNote('Voice dictation is supported in Chrome / Edge browsers.');
      return;
    }
    setVoiceNote('');
    const recognition = new SpeechRec();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);
    recognition.onresult = event => {
      const spoken = event.results[0][0].transcript;
      setForm(f => ({
        ...f,
        description: f.description ? `${f.description.trim()} ${spoken}` : spoken,
      }));
    };
    recognition.onerror = () => setVoiceNote('Could not capture voice. Please check microphone permission.');
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  const validate = () => {
    const errs = {};
    if (!form.complaintType) errs.complaintType = 'Please select a complaint category / subcategory';
    if (!form.description.trim()) errs.description = 'Description is required';
    else if (form.description.trim().length < 10) errs.description = 'At least 10 characters required';
    if (!form.building) errs.building = 'Please select a building';
    if (form.building && !form.floor) errs.floor = 'Please select a floor';
    if (requiresRoom && form.building && form.floor && !form.roomNumber.trim()) {
      errs.roomNumber = 'Room number is required for room-specific complaints';
    }
    return errs;
  };

  const submit = async e => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setLoading(true);
    setSubmitError('');
    try {
      const payload = {
        complaintType: form.complaintType,
        description: form.description.trim(),
        building: form.building,
        floor: form.floor,
        roomNumber: requiresRoom ? form.roomNumber.trim() : null,
        photoData: form.photoData,
      };
      const res = await axios.post('/api/complaints', payload);
      setSubmitted(res.data);
    } catch (err) {
      setSubmitError(err.response?.data?.error || 'Failed to submit complaint');
    } finally {
      setLoading(false);
    }
  };

  const priorityColor = { High: '#dc2626', Medium: '#d97706', Low: '#16a34a' };

  if (submitted) {
    return (
      <div>
        <div className="page-header">
          <div className="page-title">✅ Complaint Submitted & Routed!</div>
          <div className="page-subtitle">Ticket #{submitted.id} saved to database and dispatched.</div>
        </div>
        <div className="card" style={{ maxWidth: 680 }}>
          <div className="alert alert-success">
            🎉 Your complaint at <strong>{submitted.locationName}</strong> has been registered and assigned to <strong>{submitted.departmentName}</strong>.
          </div>

          <div className="ai-copilot-card">
            <div className="ai-label">🤖 AI Classification Report</div>
            <div className="ai-result">
              <div className="ai-result-item">
                <label>Category</label>
                <span className="val" style={{ color: 'var(--primary)' }}>{submitted.category}</span>
              </div>
              <div className="ai-result-item">
                <label>Priority</label>
                <span className="val" style={{ color: priorityColor[submitted.priority] }}>{submitted.priority}</span>
              </div>
              <div className="ai-result-item">
                <label>Department</label>
                <span className="val">{submitted.departmentName}</span>
              </div>
              <div className="ai-result-item">
                <label>AI Confidence</label>
                <span className="val">{submitted.confidence ? `${Math.round(submitted.confidence * 100)}%` : 'Fallback'}</span>
              </div>
            </div>

            <div style={{ marginTop: 12, fontSize: '0.82rem', color: 'var(--gray-800)', background: '#fff', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--gray-200)' }}>
              <div><strong>📍 Location:</strong> {submitted.locationName}</div>
              <div><strong>🏷 Issue Type:</strong> {submitted.complaintType} ({submitted.complaintScope === 'room' ? 'Room-Specific' : 'Common Area'})</div>
            </div>

            {submitted.aiKeywords?.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--gray-600)', marginBottom: 6 }}>
                  🔍 Explainable AI Signals:
                </div>
                <div className="chip-list">
                  {submitted.aiKeywords.map(k => <span key={k} className="xai-tag">{k}</span>)}
                </div>
              </div>
            )}

            <div style={{ marginTop: 12, fontSize: '0.8rem', color: 'var(--gray-600)' }}>
              <div><strong>Priority Reason:</strong> {submitted.priorityReason}</div>
              <div><strong>Estimated Resolution SLA:</strong> {submitted.estimatedResolution}</div>
            </div>
          </div>

          {submitted.needsManualRouting && (
            <div className="alert alert-warning" style={{ marginTop: 14 }}>
              ⚠ Confidence was below threshold (or AI offline) — complaint is safely saved and flagged for Admin manual routing.
            </div>
          )}

          {submitted.duplicateOf && (
            <div className="alert alert-info" style={{ marginTop: 14 }}>
              🔗 AI noticed this matches open complaint <strong>#{submitted.duplicateOf}</strong> and linked it for reference.
            </div>
          )}

          <div style={{ marginTop: 20, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => navigate(`/complaints/${submitted.id}`)}>Track Complaint →</button>
            <button
              className="btn btn-secondary"
              onClick={() => {
                setSubmitted(null);
                setAiPreview(null);
                setForm({ complaintType: '', description: '', building: '', floor: '', roomNumber: '', photoData: '' });
                setErrors({});
              }}
            >
              ➕ File Another
            </button>
            <button className="btn btn-secondary" onClick={() => navigate('/my-complaints')}>📋 My Complaints</button>
          </div>
        </div>
      </div>
    );
  }

  const confPct = aiPreview?.confidence ? Math.round(aiPreview.confidence * 100) : 0;

  return (
    <div>
      <div className="page-header">
        <div className="page-title">➕ File a Complaint</div>
        <div className="page-subtitle">Select the issue type and hierarchical campus location — our Scikit-Learn NLP model analyzes and routes it live.</div>
      </div>

      {/* Quick-Tap Templates */}
      <div className="card" style={{ marginBottom: 18, padding: '14px 18px' }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--gray-600)', marginBottom: 8 }}>
          ⚡ Quick-Fill Sample Issues (Room-Specific & Common-Area demos):
        </div>
        <div className="chip-list">
          {QUICK_TEMPLATES.map(t => (
            <button key={t.label} type="button" className="chip" onClick={() => applyTemplate(t)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid-2">
        {/* Left: Form */}
        <div className="card">
          <div className="card-title">
            <span>📝 Complaint Details</span>
            <button
              type="button"
              className={`btn btn-sm ${listening ? 'btn-danger' : 'btn-secondary'}`}
              onClick={toggleVoiceInput}
            >
              {listening ? '🔴 Listening…' : '🎙 Voice Input'}
            </button>
          </div>

          {voiceNote && <div className="alert alert-info">{voiceNote}</div>}
          {submitError && <div className="alert alert-error">⚠ {submitError}</div>}

          <form onSubmit={submit}>
            {/* Complaint Category / Subcategory */}
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8, flexWrap: 'wrap' }}>
                <label className="form-label" style={{ marginBottom: 0 }}>
                  🏷 Complaint Category / Subcategory <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                {selectedTypeObj && (
                  <span className={`badge ${selectedTypeObj.requiresRoom ? 'badge-ai' : 'badge-positive'}`}>
                    {selectedTypeObj.requiresRoom ? '🏫 Room-Specific' : '🏢 Common Area'}
                  </span>
                )}
              </div>
              <select
                name="complaintType"
                className={`form-control ${errors.complaintType ? 'error' : ''}`}
                value={form.complaintType}
                onChange={handleComplaintTypeChange}
              >
                <option value="">— Select issue subcategory —</option>
                <optgroup label="🏫 Room-Specific Complaints (Room No. Required)">
                  {roomTypes.map(t => (
                    <option key={t.id} value={t.label}>{t.label}</option>
                  ))}
                </optgroup>
                <optgroup label="🏢 Common-Area Complaints (Building & Floor Only)">
                  {commonTypes.map(t => (
                    <option key={t.id} value={t.label}>{t.label}</option>
                  ))}
                </optgroup>
              </select>
              {errors.complaintType && <div className="form-error">{errors.complaintType}</div>}
            </div>

            {/* Dynamic Hierarchical Location Section */}
            <div style={{ background: 'var(--gray-50)', padding: 14, borderRadius: 10, border: '1px solid var(--gray-200)', marginBottom: 16 }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--gray-800)', marginBottom: 10 }}>
                📍 Campus Location
              </div>

              {/* Step 1: Building (always shown) */}
              <div className="form-group" style={{ marginBottom: showFloorField ? 12 : 0 }}>
                <label className="form-label">
                  Building <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <select
                  name="building"
                  className={`form-control ${errors.building ? 'error' : ''}`}
                  value={form.building}
                  onChange={handleBuildingChange}
                >
                  <option value="">— Select building —</option>
                  {locationConfig.buildings.map(b => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
                {errors.building && <div className="form-error">{errors.building}</div>}
              </div>

              {/* Step 2: Floor (only shown after Building is selected) */}
              {showFloorField && (
                <div className="form-group" style={{ marginBottom: showRoomField ? 12 : 0 }}>
                  <label className="form-label">
                    Floor ({form.building}) <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <select
                    name="floor"
                    className={`form-control ${errors.floor ? 'error' : ''}`}
                    value={form.floor}
                    onChange={handleFloorChange}
                  >
                    <option value="">— Select floor —</option>
                    {availableFloors.map(fl => (
                      <option key={fl} value={fl}>{fl}</option>
                    ))}
                  </select>
                  {errors.floor && <div className="form-error">{errors.floor}</div>}
                  {!form.floor && requiresRoom && (
                    <div className="form-hint">Select a floor to enter the room number.</div>
                  )}
                </div>
              )}

              {/* Step 3: Room Number (only shown if floor selected AND complaint type is room-specific) */}
              {showRoomField && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    Room Number / Lab Name <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <input
                    name="roomNumber"
                    className={`form-control ${errors.roomNumber ? 'error' : ''}`}
                    value={form.roomNumber}
                    onChange={handle}
                    maxLength={40}
                    placeholder="e.g. 204, Lab 3, Seminar Hall"
                  />
                  {errors.roomNumber && <div className="form-error">{errors.roomNumber}</div>}
                  <div className="form-hint">
                    Saved as: {form.building} → {form.floor} → {form.roomNumber.trim() ? (/^(room|lab|hall)\b/i.test(form.roomNumber.trim()) ? form.roomNumber.trim() : `Room ${form.roomNumber.trim()}`) : 'Room …'}
                  </div>
                </div>
              )}

              {/* Common-area confirmation hint */}
              {form.building && form.floor && selectedTypeObj && !requiresRoom && (
                <div className="form-hint" style={{ marginTop: 8, color: 'var(--success)', fontWeight: 600 }}>
                  ✓ Common-area location: {form.building} → {form.floor} (no room number needed)
                </div>
              )}
            </div>

            {/* Description */}
            <div className="form-group">
              <label className="form-label">
                Describe the issue <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <textarea
                name="description"
                className={`form-control ${errors.description ? 'error' : ''}`}
                value={form.description}
                onChange={handle}
                placeholder="Describe what happened and any urgency (e.g., practical exam, sparking switch, water leakage)..."
                rows={4}
              />
              {errors.description && <div className="form-error">{errors.description}</div>}
              <div className="form-hint">{form.description.length}/1000 characters (minimum 10)</div>
            </div>

            {/* Photo attachment */}
            <div className="form-group">
              <label className="form-label">📷 Photo Evidence (optional)</label>
              <input type="file" accept="image/*" className="form-control" onChange={handlePhotoUpload} />
              {errors.photo && <div className="form-error">{errors.photo}</div>}
              {form.photoData && (
                <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 12 }}>
                  <img
                    src={form.photoData}
                    alt="Attachment preview"
                    style={{ width: 90, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--gray-200)' }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => setForm(f => ({ ...f, photoData: '' }))}
                  >
                    Remove Photo
                  </button>
                </div>
              )}
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
              {loading ? <><span className="spinner" /> Submitting & Routing…</> : '🚀 Submit Complaint'}
            </button>
          </form>
        </div>

        {/* Right: Live AI Copilot Preview */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="ai-copilot-card">
            <div className="card-title" style={{ marginBottom: 8 }}>
              <span className="ai-label">🤖 Live AI Copilot Analysis</span>
              {aiLoading && <span className="spinner" />}
            </div>

            {!aiPreview && !aiLoading && (
              <p style={{ fontSize: '0.84rem', color: 'var(--gray-600)' }}>
                Start typing your complaint (at least 10 characters) or click a quick-fill chip to see live Scikit-Learn NLP classification, confidence score, XAI keyword signals, and duplicate detection.
              </p>
            )}

            {aiPreview && (
              <>
                <div className="ai-result">
                  <div className="ai-result-item">
                    <label>Predicted Category</label>
                    <span className="val" style={{ color: 'var(--primary)' }}>{aiPreview.category}</span>
                  </div>
                  <div className="ai-result-item">
                    <label>Urgency Priority</label>
                    <span className="val" style={{ color: priorityColor[aiPreview.priority] }}>{aiPreview.priority}</span>
                  </div>
                  <div className="ai-result-item">
                    <label>Target Dept</label>
                    <span className="val">{aiPreview.department}</span>
                  </div>
                </div>

                {/* Confidence Bar */}
                <div style={{ marginTop: 14, background: '#fff', padding: 12, borderRadius: 8, border: '1px solid var(--gray-200)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 600 }}>
                    <span>Model Confidence</span>
                    <span>{confPct}%</span>
                  </div>
                  <div className="confidence-bar">
                    <div
                      className="confidence-fill"
                      style={{
                        width: `${confPct}%`,
                        background: confPct >= 60 ? 'var(--success)' : confPct >= 30 ? 'var(--warning)' : 'var(--danger)',
                      }}
                    />
                  </div>
                  {aiPreview.needs_manual_routing && (
                    <div style={{ fontSize: '0.75rem', color: 'var(--warning)', marginTop: 6, fontWeight: 600 }}>
                      ⚠ Low confidence (&lt;30%) — will be flagged for Admin manual routing.
                    </div>
                  )}
                </div>

                {/* Explainable AI Keywords */}
                {aiPreview.keywords?.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--gray-600)', marginBottom: 6 }}>
                      🔍 Why AI picked {aiPreview.category} (Top TF-IDF Signals):
                    </div>
                    <div className="chip-list">
                      {aiPreview.keywords.map(k => <span key={k} className="xai-tag">{k}</span>)}
                    </div>
                  </div>
                )}

                {/* Priority Reason & ETA */}
                <div style={{ marginTop: 12, fontSize: '0.78rem', color: 'var(--gray-600)', background: '#fff', padding: 10, borderRadius: 8, border: '1px solid var(--gray-200)' }}>
                  <div><strong>⚡ Priority Logic:</strong> {aiPreview.priority_reason}</div>
                  <div><strong>⏱ Est. Resolution:</strong> {aiPreview.estimated_resolution}</div>
                </div>

                {/* Top 3 Candidates */}
                {aiPreview.top_predictions?.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--gray-400)', marginBottom: 4 }}>
                      Top-3 Class Probabilities:
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {aiPreview.top_predictions.map(tp => (
                        <span key={tp.category} className="badge badge-submitted">
                          {tp.category}: {Math.round(tp.confidence * 100)}%
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Duplicate Warning */}
                {aiPreview.similarComplaints?.length > 0 && (
                  <div className="alert alert-warning" style={{ marginTop: 14, flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontWeight: 700 }}>
                      🔁 Possible Duplicate Issue Detected!
                    </div>
                    {aiPreview.similarComplaints.map(m => (
                      <div key={m.id} style={{ fontSize: '0.78rem', display: 'flex', justifyContent: 'space-between', width: '100%', gap: 8 }}>
                        <span>
                          <strong>#{m.id}</strong> ({Math.round(m.similarity * 100)}% match · {m.status}): {m.text.slice(0, 55)}…
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          onClick={() => navigate(`/complaints/${m.id}`)}
                        >
                          View
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
