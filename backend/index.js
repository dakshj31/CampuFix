/**
 * CampusFix Backend – Express entry point
 */

const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');

// Initialize SQLite schema & seed data on startup
require('./db/sqliteDb');

const app = express();
const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:5001';

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/api/auth', require('./routes/auth'));
app.use('/api/complaints', require('./routes/complaints'));
app.use('/api', require('./routes/misc'));

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/health', async (req, res) => {
  let aiStatus = 'unreachable';
  try {
    const r = await fetch(`${AI_SERVICE_URL}/health`, { timeout: 2000 });
    if (r.ok) aiStatus = 'ok';
  } catch {
    aiStatus = 'unreachable';
  }
  res.json({
    status: 'ok',
    service: 'CampusFix Backend',
    database: 'SQLite (persistent)',
    aiService: aiStatus,
  });
});

// ── 404 ───────────────────────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 4000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`✅  CampusFix Backend running at http://localhost:${PORT}`);
    console.log(`    AI Service expected at: ${AI_SERVICE_URL}`);
  });
}

module.exports = app;
