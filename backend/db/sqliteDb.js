/**
 * CampusFix – Persistent SQLite Relational Database (via built-in node:sqlite)
 * Implements the full relational schema with hierarchical location columns
 * (building, floor, room_number, complaint_scope, complaint_type) and
 * automatic backward-compatible migration for existing databases.
 */

const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');

const dbDir = path.join(__dirname);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const DB_PATH = process.env.DB_PATH || path.join(dbDir, 'campusfix.db');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

const LEGACY_LOCATION_MAP = {
  'loc-1': { building: 'Block A', floor: 'Second Floor', roomNumber: '204', scope: 'room', type: 'AC not working' },
  'loc-2': { building: 'Block A', floor: 'First Floor', roomNumber: 'Lab 3', scope: 'room', type: 'Computer lab issues' },
  'loc-3': { building: 'Block B', floor: 'First Floor', roomNumber: '102', scope: 'room', type: 'Broken benches or desks' },
  'loc-4': { building: 'Block B', floor: 'Second Floor', roomNumber: 'Electronics Lab', scope: 'room', type: 'Computer lab issues' },
  'loc-5': { building: 'Block C', floor: 'Ground Floor', roomNumber: 'Seminar Hall', scope: 'room', type: 'Projector not working' },
  'loc-6': { building: 'Block D', floor: 'First Floor', roomNumber: null, scope: 'common', type: 'Corridor lighting' },
  'loc-7': { building: 'Block E', floor: 'Ground Floor', roomNumber: null, scope: 'common', type: 'Water cooler not working' },
  'loc-8': { building: 'Library', floor: 'First Floor', roomNumber: 'Reading Room', scope: 'room', type: 'Broken benches or desks' },
  'loc-9': { building: 'CRPC Building', floor: 'Ground Floor', roomNumber: null, scope: 'common', type: 'Corridor cleanliness' },
  'loc-10': { building: 'Block G', floor: 'Ground Floor', roomNumber: null, scope: 'common', type: 'Staircase maintenance' },
  'loc-11': { building: 'Block A', floor: 'Ground Floor', roomNumber: null, scope: 'common', type: 'Washroom issues' },
  'loc-12': { building: 'Library', floor: 'Ground Floor', roomNumber: null, scope: 'common', type: 'Washroom issues' },
};

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      block TEXT DEFAULT '',
      area_type TEXT NOT NULL,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('student', 'faculty', 'staff', 'admin')),
      department_id TEXT REFERENCES departments(id),
      roll_no TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      location_id TEXT REFERENCES locations(id),
      building TEXT NOT NULL DEFAULT '',
      floor TEXT NOT NULL DEFAULT '',
      room_number TEXT DEFAULT NULL,
      complaint_scope TEXT NOT NULL DEFAULT 'room' CHECK(complaint_scope IN ('room', 'common')),
      complaint_type TEXT NOT NULL DEFAULT '',
      department_id TEXT NOT NULL REFERENCES departments(id),
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      priority TEXT NOT NULL CHECK(priority IN ('High', 'Medium', 'Low')),
      status TEXT NOT NULL CHECK(status IN ('Submitted', 'In Progress', 'Resolved')),
      needs_manual_routing INTEGER NOT NULL DEFAULT 0,
      confidence REAL DEFAULT 0,
      ai_keywords TEXT DEFAULT '[]',
      priority_reason TEXT DEFAULT '',
      estimated_resolution TEXT DEFAULT 'Within 24 hours',
      photo_data TEXT DEFAULT '',
      duplicate_of TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS status_history (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      note TEXT DEFAULT '',
      updated_by TEXT NOT NULL REFERENCES users(id),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL UNIQUE REFERENCES complaints(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      comment TEXT DEFAULT '',
      sentiment_label TEXT DEFAULT 'Neutral',
      sentiment_score REAL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      complaint_id TEXT REFERENCES complaints(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_corrections (
      id TEXT PRIMARY KEY,
      complaint_id TEXT REFERENCES complaints(id) ON DELETE SET NULL,
      text TEXT NOT NULL,
      original_category TEXT NOT NULL,
      corrected_category TEXT NOT NULL,
      corrected_by TEXT NOT NULL REFERENCES users(id),
      used_for_training INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);
}

function migrateHierarchicalLocations() {
  const cols = db.prepare('PRAGMA table_info(complaints)').all();
  const hasBuilding = cols.some(c => c.name === 'building');
  const locCol = cols.find(c => c.name === 'location_id');
  const locIsNotNull = locCol ? locCol.notnull === 1 : false;

  // Recreate complaints safely if migrating from legacy schema (missing building or NOT NULL location_id)
  if (!hasBuilding || locIsNotNull) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        BEGIN;
        CREATE TABLE complaints_migrated (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          location_id TEXT REFERENCES locations(id),
          building TEXT NOT NULL DEFAULT '',
          floor TEXT NOT NULL DEFAULT '',
          room_number TEXT DEFAULT NULL,
          complaint_scope TEXT NOT NULL DEFAULT 'room' CHECK(complaint_scope IN ('room', 'common')),
          complaint_type TEXT NOT NULL DEFAULT '',
          department_id TEXT NOT NULL REFERENCES departments(id),
          description TEXT NOT NULL,
          category TEXT NOT NULL,
          priority TEXT NOT NULL CHECK(priority IN ('High', 'Medium', 'Low')),
          status TEXT NOT NULL CHECK(status IN ('Submitted', 'In Progress', 'Resolved')),
          needs_manual_routing INTEGER NOT NULL DEFAULT 0,
          confidence REAL DEFAULT 0,
          ai_keywords TEXT DEFAULT '[]',
          priority_reason TEXT DEFAULT '',
          estimated_resolution TEXT DEFAULT 'Within 24 hours',
          photo_data TEXT DEFAULT '',
          duplicate_of TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        INSERT INTO complaints_migrated (
          id, user_id, location_id, building, floor, room_number, complaint_scope, complaint_type,
          department_id, description, category, priority, status, needs_manual_routing,
          confidence, ai_keywords, priority_reason, estimated_resolution, photo_data, duplicate_of,
          created_at, updated_at
        )
        SELECT
          id,
          user_id,
          location_id,
          ${hasBuilding ? "COALESCE(building, '')" : "''"},
          ${cols.some(c => c.name === 'floor') ? "COALESCE(floor, '')" : "''"},
          ${cols.some(c => c.name === 'room_number') ? 'room_number' : 'NULL'},
          ${cols.some(c => c.name === 'complaint_scope') ? "COALESCE(complaint_scope, 'room')" : "'room'"},
          ${cols.some(c => c.name === 'complaint_type') ? "COALESCE(complaint_type, '')" : "''"},
          department_id, description, category, priority, status, needs_manual_routing,
          confidence, ai_keywords, priority_reason, estimated_resolution, photo_data, duplicate_of,
          created_at, updated_at
        FROM complaints;

        DROP TABLE complaints;
        ALTER TABLE complaints_migrated RENAME TO complaints;
        COMMIT;
      `);
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Backfill any existing rows missing building/floor from legacy location_id
  const unmapped = db.prepare("SELECT id, location_id FROM complaints WHERE building = '' OR floor = ''").all();
  if (unmapped.length > 0) {
    const updateStmt = db.prepare(
      'UPDATE complaints SET building = ?, floor = ?, room_number = ?, complaint_scope = ?, complaint_type = ? WHERE id = ?'
    );
    unmapped.forEach(row => {
      const mapped = LEGACY_LOCATION_MAP[row.location_id] || {
        building: 'Block A',
        floor: 'Ground Floor',
        roomNumber: null,
        scope: 'common',
        type: 'Other common-area issue',
      };
      updateStmt.run(mapped.building, mapped.floor, mapped.roomNumber, mapped.scope, mapped.type, row.id);
    });
  }
}

function seedIfEmpty() {
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
  if (countRow.cnt > 0) return;

  const insertDept = db.prepare('INSERT INTO departments (id, name, description) VALUES (?, ?, ?)');
  [
    ['dept-1', 'IT Department', 'Campus Wi-Fi, network, projectors, smart boards, lab systems'],
    ['dept-2', 'Maintenance', 'AC/cooling, electrical wiring, furniture, plumbing and water coolers'],
    ['dept-3', 'Administration', 'Housekeeping, cleanliness, hostel/campus general services'],
  ].forEach(d => insertDept.run(...d));

  const insertLoc = db.prepare('INSERT INTO locations (id, block, area_type, name) VALUES (?, ?, ?, ?)');
  [
    ['loc-1', 'A', 'Classroom', 'Block A – Classroom 204'],
    ['loc-2', 'A', 'Lab', 'Block A – Computer Lab 3'],
    ['loc-3', 'B', 'Classroom', 'Block B – Classroom 102'],
    ['loc-4', 'B', 'Lab', 'Block B – Electronics Lab'],
    ['loc-5', 'C', 'Lecture Hall', 'Block C – Seminar Hall'],
    ['loc-6', 'D', 'Hostel', 'Hostel Block D'],
    ['loc-7', 'E', 'Hostel', 'Hostel Block E'],
    ['loc-8', '', 'Library', 'Central Library'],
    ['loc-9', '', 'Common Area', 'Main Canteen'],
    ['loc-10', '', 'Common Area', 'Sports Complex'],
    ['loc-11', '', 'Washroom', 'Ground Floor Washrooms'],
    ['loc-12', '', 'Washroom', 'Library Block Washrooms'],
  ].forEach(l => insertLoc.run(...l));

  const salt = bcrypt.genSaltSync(10);
  const now = Date.now();
  const iso = (offsetMs = 0) => new Date(now + offsetMs).toISOString();

  const insertUser = db.prepare(
    'INSERT INTO users (id, name, email, password_hash, role, department_id, roll_no, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  [
    ['user-1', 'Ayush Malik', 'student@kiet.edu', bcrypt.hashSync('student123', salt), 'student', null, '2628mca0208', iso(-86400000 * 10)],
    ['user-fac', 'Prof. R. Sharma', 'faculty@kiet.edu', bcrypt.hashSync('faculty123', salt), 'faculty', null, 'FAC-MCA-04', iso(-86400000 * 10)],
    ['user-2', 'Rajesh (IT Staff)', 'staff@kiet.edu', bcrypt.hashSync('staff123', salt), 'staff', 'dept-1', 'STF-IT-01', iso(-86400000 * 10)],
    ['user-maint', 'Vikram (Maintenance)', 'maintenance@kiet.edu', bcrypt.hashSync('staff123', salt), 'staff', 'dept-2', 'STF-MNT-02', iso(-86400000 * 10)],
    ['user-3', 'Dr. Admin Coordinator', 'admin@kiet.edu', bcrypt.hashSync('admin123', salt), 'admin', null, 'ADM-01', iso(-86400000 * 10)],
  ].forEach(u => insertUser.run(...u));

  const insertComplaint = db.prepare(`
    INSERT INTO complaints (
      id, user_id, location_id, building, floor, room_number, complaint_scope, complaint_type,
      department_id, description, category, priority, status, needs_manual_routing, confidence,
      ai_keywords, priority_reason, estimated_resolution, photo_data, duplicate_of, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedComplaints = [
    [
      'cmp-001', 'user-1', 'loc-2', 'Block A', 'First Floor', 'Lab 3', 'room', 'Computer lab issues',
      'dept-1', 'Wi-Fi is not working in Lab 3 and we have a practical exam in an hour.',
      'Wi-Fi / Network', 'High', 'In Progress', 0, 0.94,
      JSON.stringify(['wifi', 'lab', 'working']),
      'Urgency trigger ("exam") in critical Lab location',
      '1–3 hours (High Priority)', '', '', iso(-86400000 * 2), iso(-86400000 * 1),
    ],
    [
      'cmp-002', 'user-1', 'loc-1', 'Block A', 'Second Floor', '204', 'room', 'AC not working',
      'dept-2', 'The AC in Room 204 is not cooling properly and the room is very hot.',
      'AC / Cooling', 'Medium', 'Submitted', 0, 0.91,
      JSON.stringify(['ac', 'cooling', 'hot']),
      'Standard priority based on category and location',
      '4–12 hours (Medium Priority)', '', '', iso(-86400000 * 3), iso(-86400000 * 3),
    ],
    [
      'cmp-003', 'user-fac', 'loc-5', 'Block C', 'Ground Floor', 'Seminar Hall', 'room', 'Projector not working',
      'dept-1', 'Projector in seminar hall shows no display and audio speaker is silent.',
      'Projector / AV', 'High', 'Resolved', 0, 0.89,
      JSON.stringify(['projector', 'display', 'speaker']),
      'Critical Lecture/Seminar Hall equipment issue',
      '1–3 hours (High Priority)', '', '', iso(-86400000 * 5), iso(-86400000 * 4),
    ],
    [
      'cmp-004', 'user-1', 'loc-12', 'Library', 'Ground Floor', null, 'common', 'Washroom issues',
      'dept-3', 'Washrooms near the library block are not clean and have a bad smell.',
      'Cleanliness', 'Medium', 'Resolved', 0, 0.93,
      JSON.stringify(['washroom', 'clean', 'smell']),
      'Standard sanitation complaint',
      '4–12 hours (Medium Priority)', '', '', iso(-86400000 * 4), iso(-86400000 * 3.5),
    ],
    [
      'cmp-005', 'user-1', 'loc-6', 'Block D', 'First Floor', null, 'common', 'Corridor lighting',
      'dept-2', 'Electric switchboard in Block D first floor corridor is sparking, very dangerous.',
      'Electrical', 'High', 'Submitted', 0, 0.96,
      JSON.stringify(['switchboard', 'sparking', 'dangerous']),
      'Safety hazard ("sparking", "dangerous")',
      '1–2 hours (Urgent Safety)', '', '', iso(-3600000 * 52), iso(-3600000 * 52),
    ],
    [
      'cmp-006', 'user-fac', 'loc-8', 'Library', 'First Floor', 'Reading Room', 'room', 'Broken benches or desks',
      'dept-2', 'Two study chairs and a desk are broken in the Central Library reading room.',
      'Furniture', 'Low', 'Resolved', 0, 0.86,
      JSON.stringify(['chairs', 'desk', 'broken']),
      'Non-urgent furniture repair',
      '24–48 hours (Low Priority)', '', '', iso(-86400000 * 6), iso(-86400000 * 5),
    ],
    [
      'cmp-007', 'user-1', 'loc-7', 'Block B', 'First Floor', null, 'common', 'Water cooler not working',
      'dept-2', 'Drinking water cooler tap is leaking continuously on Block B First Floor.',
      'Water / Plumbing', 'High', 'In Progress', 0, 0.90,
      JSON.stringify(['water', 'cooler', 'leaking']),
      'Urgency trigger ("leaking") & Water/Plumbing risk',
      '2–4 hours (High Priority)', '', '', iso(-86400000 * 1.5), iso(-86400000 * 0.5),
    ],
  ];
  seedComplaints.forEach(c => insertComplaint.run(...c));

  const insertHist = db.prepare(
    'INSERT INTO status_history (id, complaint_id, status, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  [
    [uuidv4(), 'cmp-001', 'Submitted', 'Complaint registered and auto-routed by AI', 'user-1', iso(-86400000 * 2)],
    [uuidv4(), 'cmp-001', 'In Progress', 'IT technician inspecting router switch in Lab 3', 'user-2', iso(-86400000 * 1)],
    [uuidv4(), 'cmp-002', 'Submitted', 'Complaint registered and auto-routed by AI', 'user-1', iso(-86400000 * 3)],
    [uuidv4(), 'cmp-003', 'Submitted', 'Complaint registered and auto-routed by AI', 'user-fac', iso(-86400000 * 5)],
    [uuidv4(), 'cmp-003', 'In Progress', 'Checking HDMI splitter and projector lamp', 'user-2', iso(-86400000 * 4.5)],
    [uuidv4(), 'cmp-003', 'Resolved', 'Replaced faulty HDMI cable; display and audio tested OK', 'user-2', iso(-86400000 * 4)],
    [uuidv4(), 'cmp-004', 'Submitted', 'Complaint registered and auto-routed by AI', 'user-1', iso(-86400000 * 4)],
    [uuidv4(), 'cmp-004', 'In Progress', 'Housekeeping crew dispatched', 'user-3', iso(-86400000 * 3.8)],
    [uuidv4(), 'cmp-004', 'Resolved', 'Deep cleaning completed and sanitized', 'user-3', iso(-86400000 * 3.5)],
    [uuidv4(), 'cmp-005', 'Submitted', 'Urgent electrical hazard logged', 'user-1', iso(-3600000 * 52)],
    [uuidv4(), 'cmp-006', 'Submitted', 'Complaint registered and auto-routed by AI', 'user-fac', iso(-86400000 * 6)],
    [uuidv4(), 'cmp-006', 'In Progress', 'Carpenter assigned', 'user-maint', iso(-86400000 * 5.5)],
    [uuidv4(), 'cmp-006', 'Resolved', 'Chairs repaired and desk tightened', 'user-maint', iso(-86400000 * 5)],
    [uuidv4(), 'cmp-007', 'Submitted', 'Complaint registered and auto-routed by AI', 'user-1', iso(-86400000 * 1.5)],
    [uuidv4(), 'cmp-007', 'In Progress', 'Plumber replacing tap valve', 'user-maint', iso(-86400000 * 0.5)],
  ].forEach(h => insertHist.run(...h));

  const insertNotif = db.prepare(
    'INSERT INTO notifications (id, user_id, complaint_id, message, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  [
    [uuidv4(), 'user-1', 'cmp-001', 'Your complaint #cmp-001 is now In Progress (IT Department).', 0, iso(-86400000 * 1)],
    [uuidv4(), 'user-1', 'cmp-004', 'Your complaint #cmp-004 has been Resolved! Please rate the service.', 0, iso(-86400000 * 3.5)],
    [uuidv4(), 'user-1', 'cmp-007', 'Your complaint #cmp-007 is now In Progress (Maintenance).', 0, iso(-86400000 * 0.5)],
    [uuidv4(), 'user-fac', 'cmp-003', 'Your complaint #cmp-003 has been Resolved!', 1, iso(-86400000 * 4)],
  ].forEach(n => insertNotif.run(...n));

  const insertFb = db.prepare(
    'INSERT INTO feedback (id, complaint_id, user_id, rating, comment, sentiment_label, sentiment_score, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  [
    [uuidv4(), 'cmp-003', 'user-fac', 5, 'Fixed super quickly before the next lecture. Very helpful!', 'Positive', 0.88, iso(-86400000 * 3.8)],
    [uuidv4(), 'cmp-006', 'user-fac', 4, 'Good repair work, chairs are sturdy now.', 'Positive', 0.72, iso(-86400000 * 4.5)],
  ].forEach(f => insertFb.run(...f));
}

initSchema();
migrateHierarchicalLocations();
seedIfEmpty();

module.exports = { db, uuidv4, LEGACY_LOCATION_MAP };
