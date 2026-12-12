/**
 * Notifications, Rich Analytics, AI Lab Proxy, Locations, Departments routes
 */

const express = require('express');
const router = express.Router();
const fetch = require('node-fetch');
const { db, uuidv4 } = require('../db/sqliteDb');
const { authMiddleware, requireRole } = require('../middleware/auth');
const { BUILDING_FLOORS, BUILDINGS, COMPLAINT_TYPES } = require('../config/locationConfig');

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:5001';

// ── Notifications ─────────────────────────────────────────────────────────────
router.get('/notifications', authMiddleware, (req, res) => {
  const rows = db.prepare(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC'
  ).all(req.user.id);
  res.json(
    rows.map(n => ({
      id: n.id,
      userId: n.user_id,
      complaintId: n.complaint_id,
      message: n.message,
      isRead: Boolean(n.is_read),
      createdAt: n.created_at,
    }))
  );
});

router.patch('/notifications/:id/read', authMiddleware, (req, res) => {
  const n = db.prepare('SELECT * FROM notifications WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!n) return res.status(404).json({ error: 'Notification not found' });
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(n.id);
  res.json({ ...n, isRead: true });
});

router.patch('/notifications/read-all', authMiddleware, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ message: 'All notifications marked as read' });
});

// ── Rich Analytics (admin/staff) ──────────────────────────────────────────────
router.get('/analytics', authMiddleware, requireRole('admin', 'staff'), (req, res) => {
  const complaints = db.prepare(`
    SELECT c.*, d.name AS department_name, l.name AS location_name
    FROM complaints c
    LEFT JOIN departments d ON c.department_id = d.id
    LEFT JOIN locations l ON c.location_id = l.id
  `).all();

  const total = complaints.length;
  const byStatus = { Submitted: 0, 'In Progress': 0, Resolved: 0 };
  const byCategory = {};
  const byDept = {};
  const byPriority = { High: 0, Medium: 0, Low: 0 };
  const byLocation = {};
  const dailyMap = {};
  let overdueCount = 0;
  let manualRoutingCount = 0;

  complaints.forEach(c => {
    byStatus[c.status] = (byStatus[c.status] || 0) + 1;
    byCategory[c.category] = (byCategory[c.category] || 0) + 1;
    byPriority[c.priority] = (byPriority[c.priority] || 0) + 1;
    const dname = c.department_name || 'Unknown';
    byDept[dname] = (byDept[dname] || 0) + 1;
    const lname = c.building
      ? (c.floor ? `${c.building} (${c.floor})` : c.building)
      : (c.location_name || 'Unknown');
    byLocation[lname] = (byLocation[lname] || 0) + 1;

    const day = c.created_at.slice(0, 10);
    if (!dailyMap[day]) dailyMap[day] = { date: day, submitted: 0, resolved: 0 };
    dailyMap[day].submitted += 1;
    if (c.status === 'Resolved') dailyMap[day].resolved += 1;

    if (c.needs_manual_routing) manualRoutingCount += 1;
    if (c.status !== 'Resolved') {
      const ageH = (Date.now() - new Date(c.created_at).getTime()) / 3600000;
      if ((c.priority === 'High' && ageH > 12) || (c.priority === 'Medium' && ageH > 36) || (c.priority === 'Low' && ageH > 72)) {
        overdueCount += 1;
      }
    }
  });

  // Avg resolution time
  const resolved = complaints.filter(c => c.status === 'Resolved');
  let totalResTime = 0;
  let resCount = 0;
  resolved.forEach(c => {
    const start = db.prepare("SELECT updated_at FROM status_history WHERE complaint_id = ? AND status = 'Submitted' ORDER BY updated_at ASC LIMIT 1").get(c.id);
    const end = db.prepare("SELECT updated_at FROM status_history WHERE complaint_id = ? AND status = 'Resolved' ORDER BY updated_at DESC LIMIT 1").get(c.id);
    if (start && end) {
      totalResTime += new Date(end.updated_at) - new Date(start.updated_at);
      resCount += 1;
    }
  });
  const avgResolutionHours = resCount ? Math.round((totalResTime / resCount / 3600000) * 10) / 10 : null;

  // Feedback & sentiment breakdown
  const feedbacks = db.prepare('SELECT rating, sentiment_label FROM feedback').all();
  const avgRating = feedbacks.length
    ? Math.round((feedbacks.reduce((s, f) => s + f.rating, 0) / feedbacks.length) * 10) / 10
    : null;

  const sentimentBreakdown = { Positive: 0, Neutral: 0, Negative: 0 };
  feedbacks.forEach(f => {
    const lbl = f.sentiment_label || 'Neutral';
    sentimentBreakdown[lbl] = (sentimentBreakdown[lbl] || 0) + 1;
  });

  const correctionsCount = db.prepare('SELECT COUNT(*) AS cnt FROM ai_corrections').get().cnt;
  const aiRoutingAccuracy = total ? Math.round(((total - correctionsCount) / total) * 1000) / 10 : 100;

  const topLocations = Object.entries(byLocation)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const dailyTrend = Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date));

  res.json({
    total,
    byStatus,
    byCategory,
    byDept,
    byPriority,
    topLocations,
    dailyTrend,
    avgResolutionHours,
    avgRating,
    totalFeedbacks: feedbacks.length,
    sentimentBreakdown,
    overdueCount,
    manualRoutingCount,
    aiRoutingAccuracy,
    correctionsCount,
  });
});

// ── AI Lab Proxy Endpoints (admin/staff) ──────────────────────────────────────
router.get('/ai/metrics', authMiddleware, requireRole('admin', 'staff'), async (req, res) => {
  const corrections = db.prepare(`
    SELECT c.*, u.name AS corrected_by_name
    FROM ai_corrections c
    LEFT JOIN users u ON c.corrected_by = u.id
    ORDER BY c.created_at DESC
    LIMIT 30
  `).all();

  try {
    const aiRes = await fetch(`${AI_SERVICE_URL}/metrics`, { timeout: 4000 });
    const metrics = aiRes.ok ? await aiRes.json() : { error: 'AI metrics unavailable' };
    res.json({ online: aiRes.ok, metrics, corrections });
  } catch (err) {
    res.json({ online: false, error: err.message, metrics: null, corrections });
  }
});

router.post('/ai/sandbox', authMiddleware, requireRole('admin', 'staff'), async (req, res) => {
  const { text = '', location = '' } = req.body;
  if (!text.trim()) return res.status(400).json({ error: 'text is required' });
  try {
    const aiRes = await fetch(`${AI_SERVICE_URL}/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text.trim(), location }),
      timeout: 5000,
    });
    if (!aiRes.ok) return res.status(502).json({ error: 'AI service returned error' });
    res.json(await aiRes.json());
  } catch (err) {
    res.status(503).json({ error: `AI service unreachable: ${err.message}` });
  }
});

router.post('/ai/retrain', authMiddleware, requireRole('admin'), async (req, res) => {
  const pending = db.prepare('SELECT id, text, corrected_category FROM ai_corrections WHERE used_for_training = 0').all();
  try {
    const aiRes = await fetch(`${AI_SERVICE_URL}/retrain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        extra_samples: pending.map(p => ({ text: p.text, category: p.corrected_category })),
      }),
      timeout: 15000,
    });
    if (!aiRes.ok) {
      const errBody = await aiRes.text();
      return res.status(502).json({ error: errBody || 'Retrain failed' });
    }
    const result = await aiRes.json();
    if (pending.length) {
      db.prepare('UPDATE ai_corrections SET used_for_training = 1 WHERE used_for_training = 0').run();
    }
    res.json({ ...result, appliedCorrections: pending.length });
  } catch (err) {
    res.status(503).json({ error: `AI service unreachable: ${err.message}` });
  }
});

// ── Locations & Departments ───────────────────────────────────────────────────
router.get('/location-config', authMiddleware, (req, res) => {
  res.json({
    buildings: BUILDINGS,
    buildingFloors: BUILDING_FLOORS,
    complaintTypes: COMPLAINT_TYPES,
  });
});

router.get('/locations', authMiddleware, (req, res) => {
  res.json(
    db.prepare('SELECT id, block, area_type AS areaType, name FROM locations ORDER BY block, name').all()
  );
});

router.post('/locations', authMiddleware, requireRole('admin'), (req, res) => {
  const { block = '', areaType, name } = req.body;
  if (!areaType || !name) return res.status(400).json({ error: 'areaType and name are required' });
  const id = 'loc-' + uuidv4().slice(0, 8);
  db.prepare('INSERT INTO locations (id, block, area_type, name) VALUES (?, ?, ?, ?)').run(
    id, block.trim(), areaType.trim(), name.trim()
  );
  res.status(201).json({ id, block: block.trim(), areaType: areaType.trim(), name: name.trim() });
});

router.get('/departments', authMiddleware, (req, res) => {
  res.json(db.prepare('SELECT id, name, description FROM departments ORDER BY name').all());
});

module.exports = router;
