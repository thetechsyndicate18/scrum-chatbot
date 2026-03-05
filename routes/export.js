const express = require('express');
const XLSX = require('xlsx');
const db = require('../db/database');
const { requireManagerOrAdmin } = require('../middleware/auth');
const router = express.Router();

// SECURITY: HTML escape for PDF output to prevent XSS
function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

async function getRows(req) {
  if (req.session.user.role === 'admin') {
    return db.prepare(`SELECT u.name,u.emp_id,m.name AS manager,t.name AS team,s.date,s.completed,s.planned,s.blockers,s.goals,s.tags,s.blocker_resolved,s.created_at FROM standups s JOIN users u ON u.id=s.user_id LEFT JOIN users m ON m.id=u.manager_id LEFT JOIN teams t ON t.id=u.team_id ORDER BY s.date DESC`).all();
  }
  return db.prepare(`SELECT u.name,u.emp_id,m.name AS manager,t.name AS team,s.date,s.completed,s.planned,s.blockers,s.goals,s.tags,s.blocker_resolved,s.created_at FROM standups s JOIN users u ON u.id=s.user_id LEFT JOIN users m ON m.id=u.manager_id LEFT JOIN teams t ON t.id=u.team_id WHERE u.manager_id=? ORDER BY s.date DESC`).all(req.session.user.id);
}

router.get('/excel', requireManagerOrAdmin, async (req, res) => {
  try {
    const rows = await getRows(req);
    const data = rows.map(r => ({
      'Employee Name': r.name, 'Employee ID': r.emp_id,
      'Reporting Manager': r.manager || '—', 'Team': r.team || '—',
      'Date': r.date, 'Completed Yesterday': r.completed,
      'Planned Today': r.planned, 'Blockers': r.blockers || 'None',
      'Blocker Resolved': r.blocker_resolved ? 'Yes' : 'No',
      'Friday Goals': r.goals || '—', 'Tags': r.tags || '—',
      'Submitted At': r.created_at,
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    ws['!cols'] = [20,14,18,14,12,40,40,30,14,40,20,22].map(w => ({ wch: w }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Standups');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const fn = `standups_${new Date().toISOString().split('T')[0]}.xlsx`;
    res.setHeader('Content-Disposition', `attachment; filename="${fn}"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    // SECURITY: Prevent browsers from sniffing content type
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buf);
  } catch(e) { res.status(500).json({ error: 'Export failed' }); }
});

router.get('/pdf', requireManagerOrAdmin, async (req, res) => {
  try {
    const rows = await getRows(req);
    const todayStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    // SECURITY: Escape all user-supplied content in HTML output
    const tableRows = rows.slice(0, 200).map(r => `
      <tr>
        <td>${esc(r.name)}</td><td>${esc(r.emp_id)}</td><td>${esc(r.team || '—')}</td>
        <td>${esc(r.date)}</td>
        <td>${esc((r.completed || '').slice(0, 80))}${(r.completed||'').length > 80 ? '…' : ''}</td>
        <td>${esc((r.planned   || '').slice(0, 80))}${(r.planned||'').length > 80 ? '…' : ''}</td>
        <td>${r.blockers ? esc(r.blockers.slice(0, 50)) + (r.blockers.length > 50 ? '…' : '') : 'None'}</td>
      </tr>`).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <style>
      body { font-family: Arial, sans-serif; font-size: 10px; margin: 20px; color: #1a1a1a; }
      h1 { font-size: 18px; color: #00A84F; margin-bottom: 4px; }
      .sub { color: #666; font-size: 11px; margin-bottom: 16px; }
      table { width: 100%; border-collapse: collapse; }
      th { background: #f0f7f3; color: #00A84F; padding: 6px 8px; text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 2px solid #00A84F; }
      td { padding: 5px 8px; border-bottom: 1px solid #eee; vertical-align: top; }
      tr:nth-child(even) td { background: #f9fafb; }
    </style></head><body>
    <h1>Standup Report</h1>
    <div class="sub">Generated: ${esc(todayStr)} · Total entries: ${rows.length}</div>
    <table>
      <thead><tr><th>Employee</th><th>ID</th><th>Team</th><th>Date</th><th>Completed</th><th>Planned</th><th>Blockers</th></tr></thead>
      <tbody>${tableRows}</tbody>
    </table>
    </body></html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="standups_${new Date().toISOString().split('T')[0]}.html"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(html);
  } catch(e) { res.status(500).json({ error: 'Export failed' }); }
});

module.exports = router;
