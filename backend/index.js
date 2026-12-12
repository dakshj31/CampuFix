/**
 * CampusFix Backend – Express entry point
 * Serves REST APIs and, in production, the built React SPA from frontend/build.
 */

const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const { getAiServiceUrl } = require('./config/aiConfig');

// Initialize SQLite schema & seed data on startup
require('./db/sqliteDb');

const app = express();

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/api/auth', require('./routes/auth'));
app.use('/api/complaints', require('./routes/complaints'));
app.use('/api', require('./routes/misc'));

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/health', async (req, res) => {
  const aiUrl = getAiServiceUrl();
  let aiStatus = 'unreachable';
  try {
    const r = await fetch(`${aiUrl}/health`, { timeout: 10000 });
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

// ── Production Frontend Serving (Unified Deploy) ──────────────────────────────
const frontendBuildDir = path.join(__dirname, '..', 'frontend', 'build');
const frontendIndex = path.join(frontendBuildDir, 'index.html');
if (fs.existsSync(frontendIndex)) {
  app.use(express.static(frontendBuildDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path === '/health') return next();
    res.sendFile(frontendIndex);
  });
}

// ── 404 ───────────────────────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 4000;
if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`✅  CampusFix Backend running at http://0.0.0.0:${PORT}`);
    console.log(`    AI Service expected at: ${getAiServiceUrl()}`);
    if (fs.existsSync(frontendIndex)) {
      console.log(`    Serving production React frontend from: ${frontendBuildDir}`);
    }
  });
}

module.exports = app;
