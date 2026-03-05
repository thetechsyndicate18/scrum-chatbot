const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, '../standup.db');

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) console.error('DB open error:', err);
});

db.serialize(() => {
  db.run('PRAGMA journal_mode = WAL');
  db.run('PRAGMA foreign_keys = ON');
});

db.prepare = function(sql) {
  return {
    run: (...params) => new Promise((res, rej) => {
      db.run(sql, params, function(err) {
        if (err) rej(err); else res({ lastID: this.lastID, changes: this.changes });
      });
    }),
    get: (...params) => new Promise((res, rej) => {
      db.get(sql, params, (err, row) => { if (err) rej(err); else res(row); });
    }),
    all: (...params) => new Promise((res, rej) => {
      db.all(sql, params, (err, rows) => { if (err) rej(err); else res(rows || []); });
    }),
  };
};

db.exec = function(sql) {
  return new Promise((res, rej) => {
    db.exec(sql, (err) => { if (err) rej(err); else res(); });
  });
};

const initSchema = `
  CREATE TABLE IF NOT EXISTS teams (
    id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE,
    description TEXT DEFAULT '', created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE,
    emp_id TEXT NOT NULL UNIQUE, password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'employee', manager_id TEXT, team_id TEXT,
    theme TEXT NOT NULL DEFAULT 'dark', avatar_color TEXT DEFAULT '#38bdf8',
    job_title TEXT DEFAULT '', active INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS standups (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, date TEXT NOT NULL,
    completed TEXT NOT NULL, planned TEXT NOT NULL, blockers TEXT DEFAULT '',
    goals TEXT DEFAULT '', tags TEXT DEFAULT '',
    blocker_resolved INTEGER DEFAULT 0,
    blocker_type TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, date)
  );
  CREATE TABLE IF NOT EXISTS reactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, standup_id INTEGER NOT NULL,
    user_id TEXT NOT NULL, emoji TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(standup_id, user_id, emoji)
  );
  CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, standup_id INTEGER NOT NULL,
    user_id TEXT NOT NULL, text TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS leaves (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, date TEXT NOT NULL,
    reason TEXT DEFAULT '', leave_type TEXT DEFAULT 'other',
    half_day INTEGER DEFAULT 0, approved INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, date)
  );
  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL,
    type TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
    link_view TEXT DEFAULT '', read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`;

db.serialize(() => {
  initSchema.split(';').filter(s => s.trim()).forEach(stmt => {
    db.run(stmt + ';', err => {
      if (err && !err.message.includes('already exists')) console.error('Schema:', err.message);
    });
  });
  const migrations = [
    `ALTER TABLE leaves ADD COLUMN leave_type TEXT DEFAULT 'other'`,
    `ALTER TABLE leaves ADD COLUMN half_day INTEGER DEFAULT 0`,
    `ALTER TABLE standups ADD COLUMN tags TEXT DEFAULT ''`,
    `ALTER TABLE standups ADD COLUMN blocker_type TEXT DEFAULT ''`,
    `ALTER TABLE standups ADD COLUMN blocker_resolved INTEGER DEFAULT 0`,
    `ALTER TABLE standups ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP`,
    `ALTER TABLE users ADD COLUMN avatar_color TEXT DEFAULT '#38bdf8'`,
    `ALTER TABLE users ADD COLUMN job_title TEXT DEFAULT ''`,
  ];
  migrations.forEach(sql => { db.run(sql, () => {}); });
});

module.exports = db;
