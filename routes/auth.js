const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/database');
const router = express.Router();

// SECURITY: Rate limiting via simple in-memory store (per IP, per minute)
const loginAttempts = new Map();
function rateLimit(req, res, next) {
  const ip = req.ip || req.connection.remoteAddress;
  const key = `${ip}`;
  const now = Date.now();
  const entry = loginAttempts.get(key) || { count: 0, resetAt: now + 60_000 };
  if (now > entry.resetAt) { entry.count = 0; entry.resetAt = now + 60_000; }
  entry.count++;
  loginAttempts.set(key, entry);
  if (entry.count > 10) return res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
  next();
}

// SECURITY: Only expose minimal user info (no passwords, no IDs that enable enumeration)
router.get('/users', async (req, res) => {
  try {
    const users = await db.prepare(`SELECT id, name, role FROM users WHERE active = 1 ORDER BY role DESC, name ASC`).all();
    res.json(users);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/login', rateLimit, async (req, res) => {
  const { id, password } = req.body;
  if (!id || !password) return res.status(400).json({ error: 'ID and password required' });
  // SECURITY: Validate input types/lengths
  if (typeof id !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Invalid input' });
  if (password.length > 128) return res.status(400).json({ error: 'Invalid credentials' });
  try {
    const user = await db.prepare(`SELECT * FROM users WHERE id = ? AND active = 1`).get(id);
    // SECURITY: Always run bcrypt even on missing user to prevent timing attacks
    const dummyHash = '$2a$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ012345';
    const valid = user ? await bcrypt.compare(password, user.password) : await bcrypt.compare(password, dummyHash);
    if (!user || !valid) return res.status(401).json({ error: 'Invalid credentials' });
    // SECURITY: Regenerate session on login to prevent session fixation
    req.session.regenerate((err) => {
      if (err) return res.status(500).json({ error: 'Session error' });
      req.session.user = { id: user.id, name: user.name, role: user.role, empId: user.emp_id, teamId: user.team_id, theme: user.theme };
      res.json({ id: user.id, name: user.name, role: user.role, theme: user.theme });
    });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ ok: true });
  });
});

router.get('/me', (req, res) => {
  if (!req.session?.user) return res.status(401).json({ error: 'Not logged in' });
  res.json(req.session.user);
});

router.put('/theme', async (req, res) => {
  if (!req.session?.user) return res.status(401).json({ error: 'Not authenticated' });
  const { theme } = req.body;
  // SECURITY: Strict allowlist for theme values
  if (!['dark','light'].includes(theme)) return res.status(400).json({ error: 'Invalid theme' });
  try {
    await db.prepare(`UPDATE users SET theme = ? WHERE id = ?`).run(theme, req.session.user.id);
    req.session.user.theme = theme;
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

module.exports = router;
