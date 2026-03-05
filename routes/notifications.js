const express = require('express');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const rows = await db.prepare(`SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50`).all(req.session.user.id);
    res.json(rows);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/unread-count', requireAuth, async (req, res) => {
  try {
    const r = await db.prepare(`SELECT COUNT(*) AS c FROM notifications WHERE user_id=? AND read=0`).get(req.session.user.id);
    res.json({ count: r.c });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.put('/read-all', requireAuth, async (req, res) => {
  try {
    await db.prepare(`UPDATE notifications SET read=1 WHERE user_id=?`).run(req.session.user.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.put('/:id/read', requireAuth, async (req, res) => {
  try {
    await db.prepare(`UPDATE notifications SET read=1 WHERE id=? AND user_id=?`).run(req.params.id, req.session.user.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    await db.prepare(`DELETE FROM notifications WHERE id=? AND user_id=?`).run(req.params.id, req.session.user.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

module.exports = router;
