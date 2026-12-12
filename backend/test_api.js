/**
 * CampusFix Backend Automated API Test Suite (using built-in node:test)
 * Tests authentication, role isolation, validation, status state machine,
 * feedback constraints, and analytics aggregation against a temporary SQLite DB.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const TEST_DB = path.join(__dirname, 'db', 'test_campusfix.db');
if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
process.env.DB_PATH = TEST_DB;
process.env.AI_SERVICE_URL = 'http://127.0.0.1:59999'; // Force AI fallback in unit tests

const app = require('./index');

let server;
let baseUrl;

test.before(async () => {
  await new Promise(resolve => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  // Clean up test DB artifacts
  for (const suffix of ['', '-wal', '-shm']) {
    const p = TEST_DB + suffix;
    if (fs.existsSync(p)) {
      try { fs.unlinkSync(p); } catch {}
    }
  }
});

async function api(method, route, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('Auth login works for student, staff, admin and rejects bad password', async () => {
  const bad = await api('POST', '/api/auth/login', { email: 'student@kiet.edu', password: 'wrong' });
  assert.equal(bad.status, 401);

  const ok = await api('POST', '/api/auth/login', { email: 'student@kiet.edu', password: 'student123' });
  assert.equal(ok.status, 200);
  assert.ok(ok.data.token);
  assert.equal(ok.data.user.role, 'student');
});

test('Validation rejects empty or too-short complaint descriptions', async () => {
  const { data: auth } = await api('POST', '/api/auth/login', { email: 'student@kiet.edu', password: 'student123' });
  const empty = await api('POST', '/api/complaints', { description: '   ', locationId: 'loc-1' }, auth.token);
  assert.equal(empty.status, 400);

  const short = await api('POST', '/api/complaints', { description: 'short', locationId: 'loc-1' }, auth.token);
  assert.equal(short.status, 400);
});

test('Graceful AI fallback saves complaint safely and flags manual routing', async () => {
  const { data: auth } = await api('POST', '/api/auth/login', { email: 'student@kiet.edu', password: 'student123' });
  const created = await api(
    'POST',
    '/api/complaints',
    { description: 'WiFi is completely down in Computer Lab 3 before practical exam.', locationId: 'loc-2' },
    auth.token
  );
  assert.equal(created.status, 201);
  assert.equal(created.data.status, 'Submitted');
  assert.equal(created.data.needsManualRouting, true);
  assert.equal(created.data.aiAvailable, false);
});

test('Role-based isolation: student cannot open another user complaint', async () => {
  const { data: student } = await api('POST', '/api/auth/login', { email: 'student@kiet.edu', password: 'student123' });
  // cmp-003 belongs to user-fac (Prof. R. Sharma)
  const forbidden = await api('GET', '/api/complaints/cmp-003', null, student.token);
  assert.equal(forbidden.status, 403);
});

test('Status state machine rejects invalid jump Submitted -> Resolved and enforces sequential flow', async () => {
  const { data: student } = await api('POST', '/api/auth/login', { email: 'student@kiet.edu', password: 'student123' });
  const { data: staff } = await api('POST', '/api/auth/login', { email: 'staff@kiet.edu', password: 'staff123' });

  const created = await api(
    'POST',
    '/api/complaints',
    { description: 'Projector display blank in classroom during lecture.', locationId: 'loc-1' },
    student.token
  );
  const id = created.data.id;

  // Invalid jump: Submitted -> Resolved
  const jump = await api('PATCH', `/api/complaints/${id}/status`, { status: 'Resolved' }, staff.token);
  assert.equal(jump.status, 400);

  // Feedback rejected before Resolved
  const earlyFb = await api('POST', `/api/complaints/${id}/feedback`, { rating: 5 }, student.token);
  assert.equal(earlyFb.status, 400);

  // Valid transitions
  const step1 = await api('PATCH', `/api/complaints/${id}/status`, { status: 'In Progress', note: 'Checking cable' }, staff.token);
  assert.equal(step1.status, 200);
  assert.equal(step1.data.status, 'In Progress');

  const step2 = await api('PATCH', `/api/complaints/${id}/status`, { status: 'Resolved', note: 'Fixed' }, staff.token);
  assert.equal(step2.status, 200);
  assert.equal(step2.data.status, 'Resolved');

  // Feedback accepted once after Resolved, rejected on duplicate
  const fb1 = await api('POST', `/api/complaints/${id}/feedback`, { rating: 5, comment: 'Great job!' }, student.token);
  assert.equal(fb1.status, 201);

  const fb2 = await api('POST', `/api/complaints/${id}/feedback`, { rating: 4 }, student.token);
  assert.equal(fb2.status, 409);
});

test('Analytics endpoint restricted to staff/admin and returns accurate totals', async () => {
  const { data: student } = await api('POST', '/api/auth/login', { email: 'student@kiet.edu', password: 'student123' });
  const { data: admin } = await api('POST', '/api/auth/login', { email: 'admin@kiet.edu', password: 'admin123' });

  const denied = await api('GET', '/api/analytics', null, student.token);
  assert.equal(denied.status, 403);

  const ok = await api('GET', '/api/analytics', null, admin.token);
  assert.equal(ok.status, 200);
  assert.ok(ok.data.total >= 7);
});

test('Location config exposes 12 buildings, per-building floors, and room/common types', async () => {
  const { data: student } = await api('POST', '/api/auth/login', { email: 'student@kiet.edu', password: 'student123' });
  const cfg = await api('GET', '/api/location-config', null, student.token);
  assert.equal(cfg.status, 200);
  assert.equal(cfg.data.buildings.length, 12);
  assert.ok(cfg.data.buildings.includes('CRPC Building'));
  assert.ok(cfg.data.buildings.includes('MCA Department'));
  assert.ok(cfg.data.buildingFloors['Block A'].includes('Fourth Floor'));
  assert.equal(cfg.data.buildingFloors['Library'].includes('Fourth Floor'), false);
  assert.ok(cfg.data.complaintTypes.some(t => t.label === 'AC not working' && t.requiresRoom === true));
  assert.ok(cfg.data.complaintTypes.some(t => t.label === 'Water cooler not working' && t.requiresRoom === false));
});

test('Room-specific complaint requires valid building, floor, and room number', async () => {
  const { data: student } = await api('POST', '/api/auth/login', { email: 'student@kiet.edu', password: 'student123' });

  // Missing roomNumber for room-specific type
  const missingRoom = await api(
    'POST',
    '/api/complaints',
    {
      complaintType: 'AC not working',
      building: 'Block A',
      floor: 'Second Floor',
      description: 'AC in room 204 is not cooling at all.',
    },
    student.token
  );
  assert.equal(missingRoom.status, 400);

  // Invalid floor for Library (Library only has Ground/First/Second)
  const badFloor = await api(
    'POST',
    '/api/complaints',
    {
      complaintType: 'AC not working',
      building: 'Library',
      floor: 'Fourth Floor',
      roomNumber: '401',
      description: 'AC is not cooling on fourth floor library.',
    },
    student.token
  );
  assert.equal(badFloor.status, 400);

  // Valid room-specific submission
  const valid = await api(
    'POST',
    '/api/complaints',
    {
      complaintType: 'AC not working',
      building: 'Block A',
      floor: 'Second Floor',
      roomNumber: '204',
      description: 'AC in Room 204 is blowing hot air.',
    },
    student.token
  );
  assert.equal(valid.status, 201);
  assert.equal(valid.data.building, 'Block A');
  assert.equal(valid.data.floor, 'Second Floor');
  assert.equal(valid.data.roomNumber, '204');
  assert.equal(valid.data.complaintScope, 'room');
  assert.equal(valid.data.locationName, 'Block A → Second Floor → Room 204');
});

test('Common-area complaint requires only building and floor and stores roomNumber as null', async () => {
  const { data: student } = await api('POST', '/api/auth/login', { email: 'student@kiet.edu', password: 'student123' });

  const validCommon = await api(
    'POST',
    '/api/complaints',
    {
      complaintType: 'Water cooler not working',
      building: 'Block B',
      floor: 'First Floor',
      roomNumber: '999', // Should be ignored/cleared to null for common-area complaints
      description: 'Water cooler on first floor corridor is not dispensing water.',
    },
    student.token
  );
  assert.equal(validCommon.status, 201);
  assert.equal(validCommon.data.building, 'Block B');
  assert.equal(validCommon.data.floor, 'First Floor');
  assert.equal(validCommon.data.roomNumber, null);
  assert.equal(validCommon.data.complaintScope, 'common');
  assert.equal(validCommon.data.locationName, 'Block B → First Floor');
});
