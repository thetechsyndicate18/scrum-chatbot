const express = require('express');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const router = express.Router();

const today = () => new Date().toISOString().split('T')[0];
const isFriday = () => new Date().getDay() === 5;

// Deadline: 9:55 AM IST = 4:25 AM UTC (IST is UTC+5:30)
const DEADLINE_HOUR_UTC   = 4;
const DEADLINE_MINUTE_UTC = 25;

// IST = UTC+5:30 — convert UTC time to IST day-of-week for weekend check
function isWeekdayIST() {
  const now = new Date();
  // Shift to IST by adding 330 minutes (5h30m)
  const istMs = now.getTime() + (5.5 * 60 * 60 * 1000);
  const dayIST = new Date(istMs).getUTCDay(); // 0=Sun, 6=Sat
  return dayIST !== 0 && dayIST !== 6;
}

function isWithinWindow() {
  if (!isWeekdayIST()) return false;
  const now = new Date();
  const totalMinutesUTC = now.getUTCHours() * 60 + now.getUTCMinutes();
  const deadlineMinutesUTC = DEADLINE_HOUR_UTC * 60 + DEADLINE_MINUTE_UTC;
  return totalMinutesUTC < deadlineMinutesUTC;
}
function deadlineStr() {
  return '9:55 AM IST';
}

// SECURITY: Sanitize text input, strip control characters
function clean(s, maxLen=2000) {
  if (typeof s !== 'string') return '';
  return s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').slice(0, maxLen);
}

function validateBlockerType(bt) {
  return ['technical','managerial',''].includes(bt || '') ? (bt || '') : '';
}

router.post('/submit', requireAuth, async (req, res) => {
  const completed   = clean(req.body.completed);
  const planned     = clean(req.body.planned);
  const blockers    = clean(req.body.blockers || '');
  const goals       = clean(req.body.goals || '');
  const tags        = clean(req.body.tags || '', 200);
  const blocker_type = validateBlockerType(req.body.blocker_type);

  if (!completed || !planned) return res.status(400).json({ error: 'completed and planned required' });
  if (!isWithinWindow()) return res.status(403).json({ error: `Standup submissions are only allowed before ${deadlineStr()}.` });

  const hasBlocker = blockers.trim() && blockers.trim().toLowerCase() !== 'none';
  if (hasBlocker && !['technical','managerial'].includes(blocker_type)) {
    return res.status(400).json({ error: 'blocker_type must be "technical" or "managerial" when a blocker is reported' });
  }

  try {
    const onLeave = await db.prepare(`SELECT id FROM leaves WHERE user_id=? AND date=? AND approved=1`).get(req.session.user.id, today());
    if (onLeave) return res.status(409).json({ error: 'You are marked on leave today' });
    const existing = await db.prepare(`SELECT id FROM standups WHERE user_id=? AND date=?`).get(req.session.user.id, today());
    if (existing) return res.status(409).json({ error: 'You have already submitted a standup today.' });

    await db.prepare(`INSERT INTO standups (user_id,date,completed,planned,blockers,goals,tags,blocker_type) VALUES (?,?,?,?,?,?,?,?)`)
      .run(req.session.user.id, today(), completed, planned, blockers, isFriday() ? goals : '', tags, hasBlocker ? blocker_type : '');

    // Notify @mentioned users (SECURITY: limit mentions processed)
    const mentions = (blockers.match(/@(\w+)/g) || []).slice(0, 10);
    for (const m of mentions) {
      const mentioned = await db.prepare(`SELECT id FROM users WHERE name=? AND active=1`).get(m.slice(1));
      if (mentioned && mentioned.id !== req.session.user.id) {
        await db.prepare(`INSERT INTO notifications (user_id,type,title,body,link_view) VALUES (?,?,?,?,?)`)
          .run(mentioned.id, 'mention', `💬 ${req.session.user.name} mentioned you`, blockers.slice(0, 100), 'feed');
      }
    }
    res.json({ ok: true, isFriday: isFriday() });
  } catch(e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Already submitted today.' });
    res.status(500).json({ error: 'Server error' });
  }
});

router.put('/:id', requireAuth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
  try {
    const standup = await db.prepare(`SELECT * FROM standups WHERE id=?`).get(req.params.id);
    if (!standup) return res.status(404).json({ error: 'Not found' });
    if (standup.user_id !== req.session.user.id) return res.status(403).json({ error: 'Forbidden' });
    if (standup.date !== today()) return res.status(403).json({ error: `Only today's standup can be edited before ${deadlineStr()}.` });
    if (!isWithinWindow()) return res.status(403).json({ error: `Edit window closed at ${deadlineStr()}.` });

    const newBlockers    = clean(req.body.blockers ?? standup.blockers);
    const hasBlocker     = newBlockers.trim() && newBlockers.trim().toLowerCase() !== 'none';
    const newBlockerType = validateBlockerType(req.body.blocker_type ?? standup.blocker_type);
    if (hasBlocker && !['technical','managerial'].includes(newBlockerType)) {
      return res.status(400).json({ error: 'blocker_type must be "technical" or "managerial"' });
    }

    await db.prepare(`UPDATE standups SET completed=?,planned=?,blockers=?,goals=?,tags=?,blocker_type=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`)
      .run(
        clean(req.body.completed || standup.completed),
        clean(req.body.planned   || standup.planned),
        newBlockers,
        clean(req.body.goals ?? standup.goals),
        clean(req.body.tags  ?? standup.tags, 200),
        hasBlocker ? newBlockerType : '',
        req.params.id
      );
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.put('/:id/resolve-blocker', requireAuth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
  try {
    const standup = await db.prepare(`SELECT * FROM standups WHERE id=?`).get(req.params.id);
    if (!standup) return res.status(404).json({ error: 'Not found' });
    if (standup.user_id !== req.session.user.id && !['manager','admin'].includes(req.session.user.role)) return res.status(403).json({ error: 'Forbidden' });
    const newVal = standup.blocker_resolved ? 0 : 1;
    await db.prepare(`UPDATE standups SET blocker_resolved=? WHERE id=?`).run(newVal, req.params.id);
    res.json({ ok: true, resolved: newVal === 1 });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/window', requireAuth, (req, res) => {
  res.json({ open: isWithinWindow(), deadline: deadlineStr(), isWeekend: !isWeekdayIST() });
});

router.get('/today', requireAuth, async (req, res) => {
  try {
    const row = await db.prepare(`SELECT * FROM standups WHERE user_id=? AND date=?`).get(req.session.user.id, today());
    res.json(row || null);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/yesterday-template', requireAuth, async (req, res) => {
  try {
    const rows = await db.prepare(`SELECT * FROM standups WHERE user_id=? ORDER BY date DESC LIMIT 1`).all(req.session.user.id);
    res.json(rows[0] || null);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/mine', requireAuth, async (req, res) => {
  try {
    const rows = await db.prepare(`SELECT * FROM standups WHERE user_id=? ORDER BY date DESC`).all(req.session.user.id);
    res.json(rows);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/streak', requireAuth, async (req, res) => {
  try {
    const all = (await db.prepare(`SELECT date FROM standups WHERE user_id=? ORDER BY date DESC`).all(req.session.user.id)).map(r => r.date);
    let streak = 0, d = new Date();
    while (true) {
      if (!all.includes(d.toISOString().split('T')[0])) break;
      streak++; d.setDate(d.getDate() - 1);
    }
    res.json({ streak });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/feed', requireAuth, async (req, res) => {
  const targetDate = req.query.date || today();
  // SECURITY: Validate date format
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return res.status(400).json({ error: 'Invalid date' });
  try {
    let rows;
    if (req.session.user.role === 'admin') {
      rows = await db.prepare(`SELECT s.*,u.name,u.emp_id,t.name AS team_name FROM standups s JOIN users u ON u.id=s.user_id LEFT JOIN teams t ON t.id=u.team_id WHERE s.date=? ORDER BY u.name`).all(targetDate);
    } else if (req.session.user.role === 'manager') {
      rows = await db.prepare(`SELECT s.*,u.name,u.emp_id,t.name AS team_name FROM standups s JOIN users u ON u.id=s.user_id LEFT JOIN teams t ON t.id=u.team_id WHERE s.date=? AND (u.manager_id=? OR u.id=?) ORDER BY u.name`).all(targetDate, req.session.user.id, req.session.user.id);
    } else {
      rows = await db.prepare(`SELECT s.*,u.name,u.emp_id,t.name AS team_name FROM standups s JOIN users u ON u.id=s.user_id LEFT JOIN teams t ON t.id=u.team_id WHERE s.date=? AND u.team_id=(SELECT team_id FROM users WHERE id=?) ORDER BY u.name`).all(targetDate, req.session.user.id);
    }
    const enriched = await Promise.all(rows.map(async s => {
      const reactions = await db.prepare(`SELECT r.emoji,r.user_id,u.name AS user_name FROM reactions r JOIN users u ON u.id=r.user_id WHERE r.standup_id=?`).all(s.id);
      const comments  = await db.prepare(`SELECT c.*,u.name AS author FROM comments c JOIN users u ON u.id=c.user_id WHERE c.standup_id=? ORDER BY c.created_at`).all(s.id);
      return { ...s, reactions, comments };
    }));
    res.json(enriched);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/:id/react', requireAuth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
  const { emoji } = req.body;
  const allowed = ['👍','🚀','❤️','🔥','💯','😮','🙌','💡','⚡','🎯'];
  if (!allowed.includes(emoji)) return res.status(400).json({ error: 'Invalid emoji' });
  try {
    await db.prepare(`INSERT INTO reactions (standup_id,user_id,emoji) VALUES (?,?,?)`).run(req.params.id, req.session.user.id, emoji);
    res.json({ ok: true, action: 'added' });
  } catch(e) {
    if (e.message.includes('UNIQUE')) {
      await db.prepare(`DELETE FROM reactions WHERE standup_id=? AND user_id=? AND emoji=?`).run(req.params.id, req.session.user.id, emoji);
      res.json({ ok: true, action: 'removed' });
    } else res.status(500).json({ error: 'Server error' });
  }
});

router.post('/:id/comment', requireAuth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
  if (!['manager','admin'].includes(req.session.user.role)) return res.status(403).json({ error: 'Managers only' });
  const text = clean(req.body.text || '', 500);
  if (!text.trim()) return res.status(400).json({ error: 'Comment text required' });
  try {
    await db.prepare(`INSERT INTO comments (standup_id,user_id,text) VALUES (?,?,?)`).run(req.params.id, req.session.user.id, text.trim());
    const standup = await db.prepare(`SELECT user_id FROM standups WHERE id=?`).get(req.params.id);
    if (standup && standup.user_id !== req.session.user.id) {
      await db.prepare(`INSERT INTO notifications (user_id,type,title,body,link_view) VALUES (?,?,?,?,?)`)
        .run(standup.user_id, 'comment', `💬 ${req.session.user.name} commented on your standup`, text.slice(0, 100), 'feed');
    }
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

router.delete('/comments/:id', requireAuth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
  try {
    const comment = await db.prepare(`SELECT * FROM comments WHERE id=?`).get(req.params.id);
    if (!comment) return res.status(404).json({ error: 'Not found' });
    if (comment.user_id !== req.session.user.id && req.session.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    await db.prepare(`DELETE FROM comments WHERE id=?`).run(req.params.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

module.exports = router;
