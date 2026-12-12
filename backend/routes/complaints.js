/**
 * Complaints routes – submit, AI preview, duplicate detection, list, detail,
 * status workflow, admin AI-override, feedback with AI sentiment,
 * and hierarchical location validation (Building -> Floor -> Conditional Room).
 */

const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');
const { db, uuidv4, LEGACY_LOCATION_MAP } = require('../db/sqliteDb');
const { authMiddleware, requireRole } = require('../middleware/auth');
const {
  BUILDING_FLOORS,
  BUILDINGS,
  getComplaintTypeConfig,
  formatLocation,
} = require('../config/locationConfig');

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:5001';
const VALID_STATUSES = ['Submitted', 'In Progress', 'Resolved'];
const VALID_TRANSITIONS = {
  'Submitted': ['In Progress'],
  'In Progress': ['Resolved'],
  'Resolved': [],
};

function getDeptByName(name) {
  return (
    db.prepare('SELECT * FROM departments WHERE name = ?').get(name) ||
    db.prepare('SELECT * FROM departments WHERE id = ?').get('dept-3')
  );
}

function addNotification(userId, complaintId, message) {
  db.prepare(
    'INSERT INTO notifications (id, user_id, complaint_id, message, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)'
  ).run(uuidv4(), userId, complaintId, message, new Date().toISOString());
}

function parseKeywords(raw) {
  try {
    return JSON.parse(raw || '[]');
  } catch {
    return [];
  }
}

function computeIsOverdue(row) {
  if (row.status === 'Resolved') return false;
  const ageHours = (Date.now() - new Date(row.created_at).getTime()) / 3600000;
  if (row.priority === 'High') return ageHours > 12;
  if (row.priority === 'Medium') return ageHours > 36;
  return ageHours > 72;
}

function mapComplaint(row) {
  if (!row) return null;
  const formattedLocation = formatLocation(
    row.building,
    row.floor,
    row.room_number,
    row.location_name
  );
  return {
    id: row.id,
    userId: row.user_id,
    locationId: row.location_id || null,
    building: row.building || '',
    floor: row.floor || '',
    roomNumber: row.room_number || null,
    complaintScope: row.complaint_scope || (row.room_number ? 'room' : 'common'),
    complaintType: row.complaint_type || '',
    departmentId: row.department_id,
    description: row.description,
    category: row.category,
    priority: row.priority,
    status: row.status,
    needsManualRouting: Boolean(row.needs_manual_routing),
    confidence: row.confidence,
    aiKeywords: parseKeywords(row.ai_keywords),
    priorityReason: row.priority_reason || '',
    estimatedResolution: row.estimated_resolution || 'Within 24 hours',
    photoData: row.photo_data || '',
    duplicateOf: row.duplicate_of || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    locationName: formattedLocation,
    locationBlock: row.location_block || '',
    locationAreaType: row.location_area_type || '',
    departmentName: row.department_name || 'Unknown',
    userName: row.user_name || 'Unknown',
    userRole: row.user_role || 'student',
    isOverdue: computeIsOverdue(row),
  };
}

const BASE_SELECT = `
  SELECT c.*,
         l.name AS location_name, l.block AS location_block, l.area_type AS location_area_type,
         d.name AS department_name,
         u.name AS user_name, u.role AS user_role
  FROM complaints c
  LEFT JOIN locations l ON c.location_id = l.id
  LEFT JOIN departments d ON c.department_id = d.id
  LEFT JOIN users u ON c.user_id = u.id
`;

async function callAiClassify(description, locationName, complaintType = '') {
  const fallback = {
    category: 'Other',
    priority: 'Medium',
    department: 'Administration',
    confidence: 0,
    needs_manual_routing: true,
    keywords: [],
    top_predictions: [],
    priority_reason: 'AI service unavailable — routed for manual review',
    estimated_resolution: 'Pending manual triage',
    ai_available: false,
  };
  const enrichedText = complaintType ? `${complaintType}: ${description}` : description;
  try {
    const aiRes = await fetch(`${AI_SERVICE_URL}/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: enrichedText, location: locationName || '' }),
      timeout: 5000,
    });
    if (aiRes.ok) {
      const data = await aiRes.json();
      return { ...data, ai_available: true };
    }
    return fallback;
  } catch (err) {
    console.warn('AI service unavailable, using fallback:', err.message);
    return fallback;
  }
}

async function callAiSimilar(description, locationName) {
  try {
    const openRows = db.prepare(`
      SELECT c.id, c.description, c.category, c.status, c.created_at,
             c.building, c.floor, c.room_number, l.name AS location_name
      FROM complaints c
      LEFT JOIN locations l ON c.location_id = l.id
      WHERE c.status != 'Resolved'
      ORDER BY c.created_at DESC
      LIMIT 40
    `).all();

    if (!openRows.length) return [];

    const aiRes = await fetch(`${AI_SERVICE_URL}/similar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: description,
        location: locationName || '',
        candidates: openRows.map(r => ({
          id: r.id,
          text: r.description,
          category: r.category,
          status: r.status,
          location: formatLocation(r.building, r.floor, r.room_number, r.location_name),
          createdAt: r.created_at,
        })),
      }),
      timeout: 4000,
    });
    if (aiRes.ok) {
      const data = await aiRes.json();
      return data.matches || [];
    }
    return [];
  } catch {
    return [];
  }
}

async function callAiSentiment(comment, rating) {
  try {
    const aiRes = await fetch(`${AI_SERVICE_URL}/sentiment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: comment || '', rating }),
      timeout: 3000,
    });
    if (aiRes.ok) return await aiRes.json();
  } catch {
    // fallback rule
  }
  if (rating >= 4) return { label: 'Positive', score: 0.7 };
  if (rating <= 2) return { label: 'Negative', score: -0.7 };
  return { label: 'Neutral', score: 0.0 };
}

// POST /api/complaints/ai-preview – live AI classification & duplicate check before submitting
router.post('/ai-preview', authMiddleware, async (req, res) => {
  const {
    description = '',
    complaintType = '',
    building = '',
    floor = '',
    roomNumber = '',
    locationId = '',
  } = req.body;

  if (!description || description.trim().length < 5) {
    return res.status(400).json({ error: 'Enter at least 5 characters for AI analysis' });
  }

  let locationName = '';
  if (building) {
    const typeCfg = getComplaintTypeConfig(complaintType);
    const roomVal = typeCfg && !typeCfg.requiresRoom ? null : roomNumber;
    locationName = formatLocation(building, floor, roomVal);
  } else if (locationId) {
    const location = db.prepare('SELECT * FROM locations WHERE id = ?').get(locationId);
    locationName = location ? location.name : '';
  }

  const [aiResult, similar] = await Promise.all([
    callAiClassify(description.trim(), locationName, complaintType),
    callAiSimilar(description.trim(), locationName),
  ]);

  res.json({
    ...aiResult,
    similarComplaints: similar,
  });
});

// GET /api/complaints – list (student/faculty see own; staff see dept or all; admin sees all)
router.get('/', authMiddleware, (req, res) => {
  const scope = req.query.scope || '';
  let rows;
  if (req.user.role === 'student' || req.user.role === 'faculty') {
    rows = db.prepare(`${BASE_SELECT} WHERE c.user_id = ? ORDER BY c.created_at DESC`).all(req.user.id);
  } else if (req.user.role === 'staff' && req.user.departmentId && scope !== 'all') {
    rows = db.prepare(`${BASE_SELECT} WHERE c.department_id = ? ORDER BY c.created_at DESC`).all(req.user.departmentId);
  } else {
    rows = db.prepare(`${BASE_SELECT} ORDER BY c.created_at DESC`).all();
  }
  res.json(rows.map(mapComplaint));
});

// GET /api/complaints/:id
router.get('/:id', authMiddleware, (req, res) => {
  const row = db.prepare(`${BASE_SELECT} WHERE c.id = ?`).get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Complaint not found' });
  if ((req.user.role === 'student' || req.user.role === 'faculty') && row.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const history = db.prepare(`
    SELECT h.*, u.name AS updated_by_name, u.role AS updated_by_role
    FROM status_history h
    LEFT JOIN users u ON h.updated_by = u.id
    WHERE h.complaint_id = ?
    ORDER BY h.updated_at ASC
  `).all(row.id).map(h => ({
    id: h.id,
    complaintId: h.complaint_id,
    status: h.status,
    note: h.note || '',
    updatedBy: h.updated_by,
    updatedByName: h.updated_by_name || 'System',
    updatedByRole: h.updated_by_role || 'system',
    updatedAt: h.updated_at,
  }));

  const fbRow = db.prepare('SELECT * FROM feedback WHERE complaint_id = ?').get(row.id);
  const feedback = fbRow
    ? {
        id: fbRow.id,
        complaintId: fbRow.complaint_id,
        userId: fbRow.user_id,
        rating: fbRow.rating,
        comment: fbRow.comment,
        sentimentLabel: fbRow.sentiment_label,
        sentimentScore: fbRow.sentiment_score,
        createdAt: fbRow.created_at,
      }
    : null;

  res.json({ ...mapComplaint(row), history, feedback });
});

// POST /api/complaints – submit new complaint with hierarchical location validation
router.post('/', authMiddleware, async (req, res) => {
  const {
    description,
    complaintType = '',
    building = '',
    floor = '',
    roomNumber = '',
    locationId = '',
    photoData = '',
  } = req.body;

  if (!description || !description.trim()) {
    return res.status(400).json({ error: 'description is required' });
  }
  if (description.trim().length < 10) {
    return res.status(400).json({ error: 'description must be at least 10 characters' });
  }
  if (description.trim().length > 1000) {
    return res.status(400).json({ error: 'description must be under 1000 characters' });
  }
  if (photoData && photoData.length > 2_500_000) {
    return res.status(400).json({ error: 'Photo attachment is too large (max ~1.8MB)' });
  }

  let resolvedBuilding = String(building || '').trim();
  let resolvedFloor = String(floor || '').trim();
  let resolvedRoom = roomNumber !== undefined && roomNumber !== null ? String(roomNumber).trim() : '';
  let resolvedScope = 'room';
  let resolvedType = String(complaintType || '').trim();
  let resolvedLocationId = null;

  // Backward compatibility: if only legacy locationId is passed without hierarchical fields
  if (locationId && !resolvedBuilding && !resolvedFloor && !resolvedType) {
    const legacyLoc = db.prepare('SELECT * FROM locations WHERE id = ?').get(locationId);
    if (!legacyLoc) return res.status(400).json({ error: 'Invalid locationId' });
    const mapped = LEGACY_LOCATION_MAP[locationId] || {
      building: 'Block A',
      floor: 'Ground Floor',
      roomNumber: null,
      scope: 'common',
      type: 'Other common-area issue',
    };
    resolvedLocationId = locationId;
    resolvedBuilding = mapped.building;
    resolvedFloor = mapped.floor;
    resolvedRoom = mapped.roomNumber;
    resolvedScope = mapped.scope;
    resolvedType = mapped.type;
  } else {
    // Hierarchical validation
    const typeCfg = getComplaintTypeConfig(resolvedType);
    if (!typeCfg) {
      return res.status(400).json({ error: 'Please select a valid complaint category/subcategory' });
    }
    resolvedType = typeCfg.label;
    resolvedScope = typeCfg.scope;

    if (!resolvedBuilding || !BUILDINGS.includes(resolvedBuilding)) {
      return res.status(400).json({ error: 'Please select a valid building' });
    }

    const allowedFloors = BUILDING_FLOORS[resolvedBuilding] || [];
    if (!resolvedFloor || !allowedFloors.includes(resolvedFloor)) {
      return res.status(400).json({
        error: `Please select a valid floor for ${resolvedBuilding}`,
      });
    }

    if (typeCfg.requiresRoom) {
      if (!resolvedRoom) {
        return res.status(400).json({
          error: 'Room number is required for room-specific complaints',
        });
      }
      if (resolvedRoom.length > 40) {
        return res.status(400).json({ error: 'Room number must be 40 characters or fewer' });
      }
    } else {
      // Common-area complaint: room number must be null
      resolvedRoom = null;
    }
  }

  const formattedLocation = formatLocation(resolvedBuilding, resolvedFloor, resolvedRoom);

  const [aiResult, similar] = await Promise.all([
    callAiClassify(description.trim(), formattedLocation, resolvedType),
    callAiSimilar(description.trim(), formattedLocation),
  ]);

  const dept = getDeptByName(aiResult.department);
  const id = 'cmp-' + uuidv4().slice(0, 8);
  const now = new Date().toISOString();
  const duplicateOf = similar.length > 0 && similar[0].similarity >= 0.65 ? similar[0].id : '';
  const priority = aiResult.needs_manual_routing ? 'Medium' : (aiResult.priority || 'Medium');

  db.prepare(`
    INSERT INTO complaints (
      id, user_id, location_id, building, floor, room_number, complaint_scope, complaint_type,
      department_id, description, category, priority, status, needs_manual_routing, confidence,
      ai_keywords, priority_reason, estimated_resolution, photo_data, duplicate_of, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    req.user.id,
    resolvedLocationId,
    resolvedBuilding,
    resolvedFloor,
    resolvedRoom || null,
    resolvedScope,
    resolvedType,
    dept.id,
    description.trim(),
    aiResult.category || 'Other',
    priority,
    aiResult.needs_manual_routing ? 1 : 0,
    aiResult.confidence || 0,
    JSON.stringify(aiResult.keywords || []),
    aiResult.priority_reason || '',
    aiResult.estimated_resolution || 'Within 24 hours',
    photoData || '',
    duplicateOf,
    now,
    now
  );

  const initNote = aiResult.ai_available
    ? `AI classified as ${aiResult.category} (${Math.round((aiResult.confidence || 0) * 100)}% confidence) → routed to ${dept.name}`
    : 'AI service offline — saved safely and flagged for manual routing';

  db.prepare(
    'INSERT INTO status_history (id, complaint_id, status, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(uuidv4(), id, 'Submitted', initNote, req.user.id, now);

  if (aiResult.needs_manual_routing) {
    const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
    admins.forEach(a => addNotification(a.id, id, `New complaint #${id} needs manual routing review.`));
  } else {
    const deptStaff = db.prepare("SELECT id FROM users WHERE role = 'staff' AND department_id = ?").all(dept.id);
    deptStaff.forEach(s =>
      addNotification(s.id, id, `New ${priority} priority complaint #${id} at ${formattedLocation} routed to ${dept.name}.`)
    );
  }

  const created = db.prepare(`${BASE_SELECT} WHERE c.id = ?`).get(id);
  res.status(201).json({
    ...mapComplaint(created),
    topPredictions: aiResult.top_predictions || [],
    similarComplaints: similar,
    aiAvailable: aiResult.ai_available,
  });
});

// PATCH /api/complaints/:id/status – update status (staff/admin)
router.patch('/:id/status', authMiddleware, requireRole('staff', 'admin'), (req, res) => {
  const { status, note = '' } = req.body;
  const c = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Complaint not found' });

  if (!VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}` });
  }
  const allowed = VALID_TRANSITIONS[c.status] || [];
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: `Cannot transition from ${c.status} to ${status}` });
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE complaints SET status = ?, updated_at = ? WHERE id = ?').run(status, now, c.id);
  db.prepare(
    'INSERT INTO status_history (id, complaint_id, status, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(uuidv4(), c.id, status, note.trim() || `Status updated to ${status}`, req.user.id, now);

  const statusMsg = status === 'Resolved'
    ? `Your complaint #${c.id} has been Resolved! Please rate the service.`
    : `Your complaint #${c.id} is now ${status}${note ? `: ${note.trim()}` : '.'}`;
  addNotification(c.user_id, c.id, statusMsg);

  const updated = db.prepare(`${BASE_SELECT} WHERE c.id = ?`).get(c.id);
  res.json(mapComplaint(updated));
});

// PATCH /api/complaints/:id/assign – admin override (logs AI correction for retraining!)
router.patch('/:id/assign', authMiddleware, requireRole('admin'), (req, res) => {
  const { departmentId, priority, category } = req.body;
  const c = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Complaint not found' });

  const now = new Date().toISOString();
  let newDeptId = c.department_id;
  let newPriority = c.priority;
  let newCategory = c.category;
  let newManual = c.needs_manual_routing;

  if (departmentId) {
    const d = db.prepare('SELECT * FROM departments WHERE id = ?').get(departmentId);
    if (!d) return res.status(400).json({ error: 'Invalid departmentId' });
    newDeptId = departmentId;
    newManual = 0;
  }
  if (priority && ['High', 'Medium', 'Low'].includes(priority)) {
    newPriority = priority;
  }
  if (category && category.trim()) {
    newCategory = category.trim();
    newManual = 0;
    if (newCategory !== c.category) {
      db.prepare(`
        INSERT INTO ai_corrections (id, complaint_id, text, original_category, corrected_category, corrected_by, used_for_training, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
      `).run(uuidv4(), c.id, c.description, c.category, newCategory, req.user.id, now);
    }
  }

  db.prepare(`
    UPDATE complaints
    SET department_id = ?, priority = ?, category = ?, needs_manual_routing = ?, updated_at = ?
    WHERE id = ?
  `).run(newDeptId, newPriority, newCategory, newManual, now, c.id);

  const noteParts = [];
  if (departmentId) noteParts.push('department reassigned');
  if (priority) noteParts.push(`priority set to ${newPriority}`);
  if (category) noteParts.push(`category corrected to ${newCategory}`);
  if (noteParts.length) {
    db.prepare(
      'INSERT INTO status_history (id, complaint_id, status, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(uuidv4(), c.id, c.status, `Admin override: ${noteParts.join(', ')}`, req.user.id, now);
  }

  const updated = db.prepare(`${BASE_SELECT} WHERE c.id = ?`).get(c.id);
  res.json(mapComplaint(updated));
});

// POST /api/complaints/:id/feedback – student/faculty rating + AI sentiment analysis
router.post('/:id/feedback', authMiddleware, requireRole('student', 'faculty'), async (req, res) => {
  const c = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Complaint not found' });
  if (c.user_id !== req.user.id) return res.status(403).json({ error: 'Access denied' });
  if (c.status !== 'Resolved') return res.status(400).json({ error: 'Can only rate resolved complaints' });

  const existing = db.prepare('SELECT id FROM feedback WHERE complaint_id = ?').get(c.id);
  if (existing) {
    return res.status(409).json({ error: 'Feedback already submitted for this complaint' });
  }

  const { rating, comment = '' } = req.body;
  const numRating = Number(rating);
  if (!numRating || numRating < 1 || numRating > 5) {
    return res.status(400).json({ error: 'rating must be 1–5' });
  }

  const sentiment = await callAiSentiment(comment.trim(), numRating);
  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO feedback (id, complaint_id, user_id, rating, comment, sentiment_label, sentiment_score, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, c.id, req.user.id, numRating, comment.trim(), sentiment.label, sentiment.score, now);

  res.status(201).json({
    id,
    complaintId: c.id,
    userId: req.user.id,
    rating: numRating,
    comment: comment.trim(),
    sentimentLabel: sentiment.label,
    sentimentScore: sentiment.score,
    createdAt: now,
  });
});

module.exports = router;
