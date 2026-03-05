require('dotenv').config();
const bcrypt = require('bcryptjs');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'standup.db');
const db = new sqlite3.Database(DB_PATH);

function uid(p='U') { return p + Math.random().toString(36).slice(2,8).toUpperCase(); }
function run(sql, params=[]) { return new Promise((res,rej) => db.run(sql, params, function(err){ if(err) rej(err); else res(this); })); }

async function seed() {
  // ── Tables ─────────────────────────────────────────────────────────────────
  await run(`CREATE TABLE IF NOT EXISTS teams (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT DEFAULT '', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, emp_id TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'employee', manager_id TEXT, team_id TEXT, theme TEXT NOT NULL DEFAULT 'light', active INTEGER NOT NULL DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS standups (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, date TEXT NOT NULL, completed TEXT NOT NULL, planned TEXT NOT NULL, blockers TEXT DEFAULT '', goals TEXT DEFAULT '', tags TEXT DEFAULT '', blocker_resolved INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, date))`);
  await run(`CREATE TABLE IF NOT EXISTS reactions (id INTEGER PRIMARY KEY AUTOINCREMENT, standup_id INTEGER NOT NULL, user_id TEXT NOT NULL, emoji TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(standup_id, user_id, emoji))`);
  await run(`CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, standup_id INTEGER NOT NULL, user_id TEXT NOT NULL, text TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS leaves (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, date TEXT NOT NULL, reason TEXT DEFAULT '', leave_type TEXT DEFAULT 'other', half_day INTEGER DEFAULT 0, approved INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, date))`);
  await run(`CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, link_view TEXT DEFAULT '', read INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`);

  // ── Teams ───────────────────────────────────────────────────────────────────
  // 4 managers → 4 teams, roughly balanced across 10 employees
  const t1 = uid('T'), t2 = uid('T'), t3 = uid('T'), t4 = uid('T');
  await run(`INSERT OR IGNORE INTO teams (id,name,description) VALUES (?,?,?)`, [t1, 'SW Integration',  'Software integration & validation – LRT PF26']);
  await run(`INSERT OR IGNORE INTO teams (id,name,description) VALUES (?,?,?)`, [t2, 'Embedded Systems', 'Embedded firmware & BSP – LRT PF26']);
  await run(`INSERT OR IGNORE INTO teams (id,name,description) VALUES (?,?,?)`, [t3, 'HIL & Testing',    'Hardware-in-the-loop testing & automation']);
  await run(`INSERT OR IGNORE INTO teams (id,name,description) VALUES (?,?,?)`, [t4, 'AUTOSAR & Tools',  'AUTOSAR stack configuration & toolchain']);

  // ── IDs ─────────────────────────────────────────────────────────────────────
  const adminId  = uid();
  const mVidya   = uid();   // Vidya Kadam      → SW Integration
  const mKiran   = uid();   // Kiran Tayde       → Embedded Systems
  const mDatta   = uid();   // Dattatray Pisal   → HIL & Testing
  const mArpit   = uid();   // Arpit Sharma      → AUTOSAR & Tools

  // ── Password hash (all employees: "kpit@123", managers: "mgr@kpit") ─────────
  const empHash  = bcrypt.hashSync('kpit@123', 10);
  const mgrHash  = bcrypt.hashSync('mgr@kpit',  10);
  const adminHash= bcrypt.hashSync('admin@kpit', 10);

  // ── Users ───────────────────────────────────────────────────────────────────
  //  [id, name, emp_id, password, role, manager_id, team_id]
  const users = [
    // Admin
    [adminId, 'Admin',              'ADM001', adminHash, 'admin',    null,    null ],

    // Managers (report to admin)
    [mVidya,  'Vidya Kadam',        'MGR001', mgrHash,   'manager',  adminId, t1   ],
    [mKiran,  'Kiran Tayde',        'MGR002', mgrHash,   'manager',  adminId, t2   ],
    [mDatta,  'Dattatray Pisal',    'MGR003', mgrHash,   'manager',  adminId, t3   ],
    [mArpit,  'Arpit Sharma',       'MGR004', mgrHash,   'manager',  adminId, t4   ],

    // Employees — distributed across 4 teams (2–3 per manager)
    // Team 1 – SW Integration  (Vidya Kadam)
    [uid(), 'Tejas Bibekar',      'EMP001', empHash, 'employee', mVidya,  t1],
    [uid(), 'Shubham Salunkhe',   'EMP002', empHash, 'employee', mVidya,  t1],
    [uid(), 'Harish Pareek',      'EMP003', empHash, 'employee', mVidya,  t1],

    // Team 2 – Embedded Systems  (Kiran Tayde)
    [uid(), 'Rucha Pahade',       'EMP004', empHash, 'employee', mKiran,  t2],
    [uid(), 'Tejashri Dalvi',     'EMP005', empHash, 'employee', mKiran,  t2],
    [uid(), 'Pratiksha Lugade',   'EMP006', empHash, 'employee', mKiran,  t2],

    // Team 3 – HIL & Testing  (Dattatray Pisal)
    [uid(), 'Sayali Bakal',       'EMP007', empHash, 'employee', mDatta,  t3],
    [uid(), 'Rutuja More',        'EMP008', empHash, 'employee', mDatta,  t3],

    // Team 4 – AUTOSAR & Tools  (Arpit Sharma)
    [uid(), 'Vedant Mahajan',     'EMP009', empHash, 'employee', mArpit,  t4],
    [uid(), 'Pravin Khandge',     'EMP010', empHash, 'employee', mArpit,  t4],
  ];

  for (const u of users) {
    await run(
      `INSERT OR IGNORE INTO users (id,name,emp_id,password,role,manager_id,team_id) VALUES (?,?,?,?,?,?,?)`,
      u
    );
  }

  console.log('\n✅  KPIT LRT PF26 — Database seeded successfully!\n');
  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║  KPIT × HONDA · LRT PF26 · Standup Portal — Login Credentials  ║');
  console.log('╠══════════════════╦════════════════╦══════════════╦══════════════╣');
  console.log('║  Role            ║ Name           ║ Emp ID       ║ Password     ║');
  console.log('╠══════════════════╬════════════════╬══════════════╬══════════════╣');
  console.log('║  admin           ║ Admin          ║ ADM001       ║ admin@kpit   ║');
  console.log('╠══════════════════╬════════════════╬══════════════╬══════════════╣');
  console.log('║  manager         ║ Vidya Kadam    ║ MGR001       ║ mgr@kpit     ║');
  console.log('║  manager         ║ Kiran Tayde    ║ MGR002       ║ mgr@kpit     ║');
  console.log('║  manager         ║ Dattatray Pisal║ MGR003       ║ mgr@kpit     ║');
  console.log('║  manager         ║ Arpit Sharma   ║ MGR004       ║ mgr@kpit     ║');
  console.log('╠══════════════════╬════════════════╬══════════════╬══════════════╣');
  console.log('║  employee        ║ Tejas Bibekar  ║ EMP001       ║ kpit@123     ║');
  console.log('║  employee        ║ Shubham Salunkhe║EMP002       ║ kpit@123     ║');
  console.log('║  employee        ║ Harish Pareek  ║ EMP003       ║ kpit@123     ║');
  console.log('║  employee        ║ Rucha Pahade   ║ EMP004       ║ kpit@123     ║');
  console.log('║  employee        ║ Tejashri Dalvi ║ EMP005       ║ kpit@123     ║');
  console.log('║  employee        ║ Pratiksha Lugade║EMP006       ║ kpit@123     ║');
  console.log('║  employee        ║ Sayali Bakal   ║ EMP007       ║ kpit@123     ║');
  console.log('║  employee        ║ Rutuja More    ║ EMP008       ║ kpit@123     ║');
  console.log('║  employee        ║ Vedant Mahajan ║ EMP009       ║ kpit@123     ║');
  console.log('║  employee        ║ Pravin Khandge ║ EMP010       ║ kpit@123     ║');
  console.log('╠══════════════════╩════════════════╩══════════════╩══════════════╣');
  console.log('║  Teams: SW Integration · Embedded Systems · HIL & Testing      ║');
  console.log('║         AUTOSAR & Tools                                         ║');
  console.log('╚══════════════════════════════════════════════════════════════════╝');
  console.log('\n▶  Run:   node server.js');
  console.log('   Open:  http://localhost:3000\n');

  db.close();
}

seed().catch(e => { console.error('❌ Seed error:', e); db.close(); });
