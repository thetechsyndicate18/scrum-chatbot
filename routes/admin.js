const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/database');
const { requireAdmin, requireManagerOrAdmin, requireAuth } = require('../middleware/auth');
const router = express.Router();

const today = () => new Date().toISOString().split('T')[0];
// SECURITY: Cryptographically sufficient UID using crypto module
const { randomBytes } = require('crypto');
function uid(p='E') { return p + randomBytes(4).toString('hex').toUpperCase(); }

// SECURITY: Input sanitiser — strip control characters
function sanitize(str) { return typeof str === 'string' ? str.replace(/[\x00-\x1F\x7F]/g, '').trim() : ''; }

// SECURITY: Validate pagination to prevent DoS via huge offsets
function parsePage(query) {
  const page = Math.max(1, parseInt(query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit) || 10));
  return { page, limit, offset: (page - 1) * limit };
}

/* ── TEAMS ── */
router.get('/teams', requireAuth, async (req, res) => {
  try {
    const teams = await db.prepare(`SELECT t.*, COUNT(u.id) AS member_count FROM teams t LEFT JOIN users u ON u.team_id = t.id AND u.active=1 GROUP BY t.id ORDER BY t.name`).all();
    res.json(teams);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/teams', requireAdmin, async (req, res) => {
  const name = sanitize(req.body.name);
  if (!name || name.length > 80) return res.status(400).json({ error: 'Team name required (max 80 chars)' });
  const id = uid('T');
  try {
    await db.prepare(`INSERT INTO teams (id, name, description) VALUES (?,?,?)`).run(id, name, sanitize(req.body.description || '').slice(0, 300));
    res.json({ ok: true, id, name });
  } catch(e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Team name already exists' });
    res.status(500).json({ error: 'Server error' });
  }
});

router.put('/teams/:id', requireAdmin, async (req, res) => {
  // SECURITY: Validate ID param
  if (!/^[A-Z0-9]+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
  const name = sanitize(req.body.name);
  if (!name || name.length > 80) return res.status(400).json({ error: 'Name required' });
  try {
    await db.prepare(`UPDATE teams SET name=?, description=? WHERE id=?`).run(name, sanitize(req.body.description || '').slice(0, 300), req.params.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.delete('/teams/:id', requireAdmin, async (req, res) => {
  if (!/^[A-Z0-9]+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
  try {
    await db.prepare(`UPDATE users SET team_id = NULL WHERE team_id = ?`).run(req.params.id);
    await db.prepare(`DELETE FROM teams WHERE id = ?`).run(req.params.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

/* ── EMPLOYEES ── */
router.get('/employees', requireManagerOrAdmin, async (req, res) => {
  try {
    let rows;
    if (req.session.user.role === 'admin') {
      rows = await db.prepare(`SELECT u.id, u.name, u.emp_id, u.role, u.manager_id, u.team_id, u.active, u.created_at, m.name AS manager_name, t.name AS team_name FROM users u LEFT JOIN users m ON m.id = u.manager_id LEFT JOIN teams t ON t.id = u.team_id WHERE u.active = 1 ORDER BY u.role DESC, u.name ASC`).all();
    } else {
      rows = await db.prepare(`SELECT u.id, u.name, u.emp_id, u.role, u.manager_id, u.team_id, u.active, u.created_at, m.name AS manager_name, t.name AS team_name FROM users u LEFT JOIN users m ON m.id = u.manager_id LEFT JOIN teams t ON t.id = u.team_id WHERE u.active = 1 AND u.manager_id = ? ORDER BY u.name`).all(req.session.user.id);
    }
    res.json(rows);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/employees', requireAdmin, async (req, res) => {
  const name = sanitize(req.body.name);
  const emp_id = sanitize(req.body.emp_id);
  const { password, role, manager_id, team_id } = req.body;
  if (!name || !emp_id || !password) return res.status(400).json({ error: 'name, emp_id and password required' });
  if (name.length > 80 || emp_id.length > 20) return res.status(400).json({ error: 'Input too long' });
  if (typeof password !== 'string' || password.length < 4 || password.length > 128) return res.status(400).json({ error: 'Password must be 4–128 characters' });
  // SECURITY: Validate role against allowlist
  const allowedRoles = ['employee', 'manager', 'admin'];
  const safeRole = allowedRoles.includes(role) ? role : 'employee';
  const hash = await bcrypt.hash(password, 12); // SECURITY: rounds=12 (was 10)
  const id = uid();
  try {
    await db.prepare(`INSERT INTO users (id,name,emp_id,password,role,manager_id,team_id) VALUES (?,?,?,?,?,?,?)`)
      .run(id, name, emp_id, hash, safeRole, manager_id || null, team_id || null);
    res.json({ ok: true, id, name });
  } catch(e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Name or Emp ID already exists' });
    res.status(500).json({ error: 'Server error' });
  }
});

router.put('/employees/:id', requireAdmin, async (req, res) => {
  if (!/^[A-Z0-9]+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
  const name = sanitize(req.body.name);
  const emp_id = sanitize(req.body.emp_id);
  const { password, role, manager_id, team_id } = req.body;
  if (!name || !emp_id) return res.status(400).json({ error: 'name and emp_id required' });
  // SECURITY: Prevent privilege escalation — only allow valid roles
  const allowedRoles = ['employee', 'manager', 'admin'];
  const safeRole = allowedRoles.includes(role) ? role : 'employee';
  try {
    if (password) {
      if (typeof password !== 'string' || password.length < 4 || password.length > 128) return res.status(400).json({ error: 'Password must be 4–128 characters' });
      await db.prepare(`UPDATE users SET name=?,emp_id=?,password=?,role=?,manager_id=?,team_id=? WHERE id=?`)
        .run(name, emp_id, await bcrypt.hash(password, 12), safeRole, manager_id || null, team_id || null, req.params.id);
    } else {
      await db.prepare(`UPDATE users SET name=?,emp_id=?,role=?,manager_id=?,team_id=? WHERE id=?`)
        .run(name, emp_id, safeRole, manager_id || null, team_id || null, req.params.id);
    }
    res.json({ ok: true });
  } catch(e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Name or Emp ID already exists' });
    res.status(500).json({ error: 'Server error' });
  }
});

router.delete('/employees/:id', requireAdmin, async (req, res) => {
  if (req.params.id === req.session.user.id) return res.status(400).json({ error: 'Cannot remove yourself' });
  if (!/^[A-Z0-9]+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
  try {
    await db.prepare(`UPDATE users SET active = 0 WHERE id = ?`).run(req.params.id);
    await db.prepare(`UPDATE users SET manager_id = NULL WHERE manager_id = ?`).run(req.params.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

/* ── LEAVE ── */
router.get('/leaves', requireAuth, async (req, res) => {
  // SECURITY: Only managers/admins can query arbitrary user_id
  const { user_id, month } = req.query;
  const isPrivileged = ['manager', 'admin'].includes(req.session.user.role);
  const targetUserId = (user_id && isPrivileged) ? user_id : req.session.user.id;
  // SECURITY: Validate month format to prevent injection
  if (month && !/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'Invalid month format' });
  try {
    let rows;
    if (month) {
      rows = await db.prepare(`SELECT l.*, u.name FROM leaves l JOIN users u ON u.id = l.user_id WHERE l.user_id = ? AND l.date LIKE ? ORDER BY l.date DESC`).all(targetUserId, month + '%');
    } else {
      rows = await db.prepare(`SELECT l.*, u.name FROM leaves l JOIN users u ON u.id = l.user_id WHERE l.user_id = ? ORDER BY l.date DESC`).all(targetUserId);
    }
    res.json(rows);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/leaves', requireAuth, async (req, res) => {
  const { date, reason, leave_type, half_day } = req.body;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Valid date required (YYYY-MM-DD)' });
  const allowedTypes = ['sick', 'vacation', 'wfh', 'personal', 'other'];
  const safeType = allowedTypes.includes(leave_type) ? leave_type : 'other';
  try {
    await db.prepare(`INSERT INTO leaves (user_id, date, reason, leave_type, half_day) VALUES (?,?,?,?,?)`)
      .run(req.session.user.id, date, sanitize(reason || '').slice(0, 200), safeType, half_day ? 1 : 0);
    res.json({ ok: true });
  } catch(e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Leave already marked for this date' });
    res.status(500).json({ error: 'Server error' });
  }
});

router.delete('/leaves/:id', requireAuth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
  try {
    const leave = await db.prepare(`SELECT * FROM leaves WHERE id = ?`).get(req.params.id);
    if (!leave) return res.status(404).json({ error: 'Not found' });
    if (leave.user_id !== req.session.user.id && req.session.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    await db.prepare(`DELETE FROM leaves WHERE id = ?`).run(req.params.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

/* ── STANDUPS (admin view) ── */
router.get('/standups', requireManagerOrAdmin, async (req, res) => {
  const { page, limit, offset } = parsePage(req.query);
  try {
    let rows, count;
    if (req.session.user.role === 'admin') {
      rows = await db.prepare(`SELECT s.*,u.name,u.emp_id,m.name AS manager_name,t.name AS team_name FROM standups s JOIN users u ON u.id=s.user_id LEFT JOIN users m ON m.id=u.manager_id LEFT JOIN teams t ON t.id=u.team_id ORDER BY s.date DESC LIMIT ? OFFSET ?`).all(limit, offset);
      count = (await db.prepare(`SELECT COUNT(*) AS c FROM standups`).get()).c;
    } else {
      rows = await db.prepare(`SELECT s.*,u.name,u.emp_id,m.name AS manager_name,t.name AS team_name FROM standups s JOIN users u ON u.id=s.user_id LEFT JOIN users m ON m.id=u.manager_id LEFT JOIN teams t ON t.id=u.team_id WHERE u.manager_id=? ORDER BY s.date DESC LIMIT ? OFFSET ?`).all(req.session.user.id, limit, offset);
      count = (await db.prepare(`SELECT COUNT(*) AS c FROM standups s JOIN users u ON u.id=s.user_id WHERE u.manager_id=?`).get(req.session.user.id)).c;
    }
    res.json({ rows, total: count, page, limit });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

/* ── MISSING ── */
router.get('/missing', requireManagerOrAdmin, async (req, res) => {
  const todayStr = today();
  try {
    let missing;
    if (req.session.user.role === 'admin') {
      missing = await db.prepare(`SELECT u.id,u.name,u.emp_id,m.name AS manager_name,t.name AS team_name FROM users u LEFT JOIN users m ON m.id=u.manager_id LEFT JOIN teams t ON t.id=u.team_id WHERE u.role='employee' AND u.active=1 AND u.id NOT IN (SELECT user_id FROM standups WHERE date=?) AND u.id NOT IN (SELECT user_id FROM leaves WHERE date=? AND approved=1)`).all(todayStr, todayStr);
    } else {
      missing = await db.prepare(`SELECT u.id,u.name,u.emp_id,m.name AS manager_name,t.name AS team_name FROM users u LEFT JOIN users m ON m.id=u.manager_id LEFT JOIN teams t ON t.id=u.team_id WHERE u.manager_id=? AND u.active=1 AND u.id NOT IN (SELECT user_id FROM standups WHERE date=?) AND u.id NOT IN (SELECT user_id FROM leaves WHERE date=? AND approved=1)`).all(req.session.user.id, todayStr, todayStr);
    }
    res.json(missing);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

/* ── ANALYTICS ── */
router.get('/analytics', requireManagerOrAdmin, async (req, res) => {
  const todayStr = today();
  const sevenAgo = new Date(); sevenAgo.setDate(sevenAgo.getDate() - 7);
  const weekStart = sevenAgo.toISOString().split('T')[0];
  try {
    let stats;
    if (req.session.user.role === 'admin') {
      stats = await db.prepare(`SELECT u.id,u.name,u.emp_id,m.name AS manager_name,t.name AS team_name,COUNT(s.id) AS total_submissions,MAX(CASE WHEN s.date=? THEN 1 ELSE 0 END) AS submitted_today,SUM(CASE WHEN s.date>=? THEN 1 ELSE 0 END) AS last_7_days,MAX(s.date) AS last_submission,(SELECT COUNT(*) FROM leaves l WHERE l.user_id=u.id) AS leave_days FROM users u LEFT JOIN standups s ON s.user_id=u.id LEFT JOIN users m ON m.id=u.manager_id LEFT JOIN teams t ON t.id=u.team_id WHERE u.role='employee' AND u.active=1 GROUP BY u.id ORDER BY total_submissions DESC`).all(todayStr, weekStart);
    } else {
      stats = await db.prepare(`SELECT u.id,u.name,u.emp_id,m.name AS manager_name,t.name AS team_name,COUNT(s.id) AS total_submissions,MAX(CASE WHEN s.date=? THEN 1 ELSE 0 END) AS submitted_today,SUM(CASE WHEN s.date>=? THEN 1 ELSE 0 END) AS last_7_days,MAX(s.date) AS last_submission,(SELECT COUNT(*) FROM leaves l WHERE l.user_id=u.id) AS leave_days FROM users u LEFT JOIN standups s ON s.user_id=u.id LEFT JOIN users m ON m.id=u.manager_id LEFT JOIN teams t ON t.id=u.team_id WHERE u.role='employee' AND u.active=1 AND u.manager_id=? GROUP BY u.id ORDER BY total_submissions DESC`).all(todayStr, weekStart, req.session.user.id);
    }
    res.json(stats);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

/* ── BLOCKER TRENDS ── */
router.get('/blocker-trends', requireManagerOrAdmin, async (req, res) => {
  // SECURITY: Validate and clamp days param
  const days = Math.min(365, Math.max(1, parseInt(req.query.days) || 30));
  const since = new Date(); since.setDate(since.getDate() - days);
  const sinceStr = since.toISOString().split('T')[0];
  try {
    let rows;
    if (req.session.user.role === 'admin') {
      rows = await db.prepare(`SELECT s.blockers, s.blocker_type, s.date, u.name FROM standups s JOIN users u ON u.id=s.user_id WHERE s.date >= ? AND s.blockers != '' ORDER BY s.date DESC`).all(sinceStr);
    } else {
      rows = await db.prepare(`SELECT s.blockers, s.blocker_type, s.date, u.name FROM standups s JOIN users u ON u.id=s.user_id WHERE s.date >= ? AND s.blockers != '' AND u.manager_id=? ORDER BY s.date DESC`).all(sinceStr, req.session.user.id);
    }
    const stopWords = new Set(['the','a','an','is','are','was','were','and','or','but','not','to','of','in','on','at','for','with','my','i','we','it','this','that','have','has','been','be','no','none']);
    function buildFreq(subset) {
      const freq = {};
      subset.forEach(r => {
        r.blockers.toLowerCase().replace(/[^a-z0-9\s]/g,'').split(/\s+/).forEach(w => {
          if (w.length > 2 && !stopWords.has(w)) freq[w] = (freq[w]||0)+1;
        });
      });
      return Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,20).map(([word,count])=>({word,count}));
    }
    const technical  = rows.filter(r => r.blocker_type === 'technical');
    const managerial = rows.filter(r => r.blocker_type === 'managerial');
    const classified = [...technical, ...managerial];
    res.json({
      summary: { total: classified.length, technical: technical.length, managerial: managerial.length },
      trends: { technical: buildFreq(technical), managerial: buildFreq(managerial), all: buildFreq(classified) },
      rawEntries: classified
    });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

/* ── ORG CHART ── */
router.get('/org-chart', requireAuth, async (req, res) => {
  try {
    const users = await db.prepare(`SELECT u.id, u.name, u.emp_id, u.role, u.manager_id, t.name AS team_name FROM users u LEFT JOIN teams t ON t.id=u.team_id WHERE u.active=1 ORDER BY u.role DESC, u.name ASC`).all();
    res.json(users);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

/* ── TEAM VELOCITY ── */
router.get('/team-velocity', requireManagerOrAdmin, async (req, res) => {
  const days = Math.min(365, Math.max(1, parseInt(req.query.days) || 30));
  const since = new Date(); since.setDate(since.getDate() - days);
  const sinceStr = since.toISOString().split('T')[0];
  try {
    let rows;
    if (req.session.user.role === 'admin') {
      rows = await db.prepare(`SELECT t.name AS team_name, s.date, COUNT(s.id) AS submissions FROM standups s JOIN users u ON u.id=s.user_id JOIN teams t ON t.id=u.team_id WHERE s.date >= ? GROUP BY t.id, s.date ORDER BY s.date DESC`).all(sinceStr);
    } else {
      rows = await db.prepare(`SELECT t.name AS team_name, s.date, COUNT(s.id) AS submissions FROM standups s JOIN users u ON u.id=s.user_id JOIN teams t ON t.id=u.team_id WHERE s.date >= ? AND u.manager_id=? GROUP BY t.id, s.date ORDER BY s.date DESC`).all(sinceStr, req.session.user.id);
    }
    const byWeek = {};
    rows.forEach(r => {
      const d = new Date(r.date + 'T00:00:00');
      const weekStart = new Date(d); weekStart.setDate(d.getDate() - d.getDay());
      const wk = weekStart.toISOString().split('T')[0];
      if (!byWeek[wk]) byWeek[wk] = { week: wk, total: 0 };
      byWeek[wk].total += r.submissions;
    });
    res.json({ weekly: Object.values(byWeek).sort((a,b) => a.week.localeCompare(b.week)), daily: rows });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

/* ── PROFILE ── */
router.get('/profile/:id', requireAuth, async (req, res) => {
  // SECURITY: Employees can only view their own profile; managers/admins can view anyone
  const isPrivileged = ['manager', 'admin'].includes(req.session.user.role);
  if (!isPrivileged && req.params.id !== req.session.user.id) return res.status(403).json({ error: 'Forbidden' });
  try {
    const user = await db.prepare(`SELECT u.id,u.name,u.emp_id,u.role,u.team_id,u.job_title,u.created_at,t.name AS team_name,m.name AS manager_name FROM users u LEFT JOIN teams t ON t.id=u.team_id LEFT JOIN users m ON m.id=u.manager_id WHERE u.id=? AND u.active=1`).get(req.params.id);
    if (!user) return res.status(404).json({ error: 'Not found' });
    const stats = await db.prepare(`SELECT COUNT(*) AS total, MAX(date) AS last_date FROM standups WHERE user_id=?`).get(req.params.id);
    const allDates = (await db.prepare(`SELECT date FROM standups WHERE user_id=? ORDER BY date DESC`).all(req.params.id)).map(r => r.date);
    let streak = 0, d = new Date();
    while (allDates.includes(d.toISOString().split('T')[0])) { streak++; d.setDate(d.getDate() - 1); }
    res.json({ ...user, total_standups: stats.total, last_standup: stats.last_date, streak });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

module.exports = router;
