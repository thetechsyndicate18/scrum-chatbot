# ⚡ Standup Pro v3 — Comprehensive Upgrade

A production-ready Daily Scrum Platform with every feature you need.

---

## 🚀 Quick Start

```bash
npm install
node seed.js       # one-time setup
node server.js     # http://localhost:3000
```

---

## 🔐 Default Logins

| Name    | Password | Role     | Team        |
|---------|----------|----------|-------------|
| Admin   | admin    | Admin    | —           |
| Priya   | mgr1     | Manager  | Engineering |
| Rohan   | mgr2     | Manager  | Design      |
| Tejas   | 1        | Employee | Engineering |
| Shubham | 1        | Employee | Engineering |
| Harish  | 1        | Employee | Engineering |
| Rucha   | 1        | Employee | Design      |
| Ananya  | 1        | Employee | Design      |

---

## ✨ What's New in v3

### 🗃️ Database Upgrades
| Change | Details |
|---|---|
| `leaves.leave_type` | sick / vacation / wfh / personal / other |
| `leaves.half_day` | Boolean flag for half-day leaves |
| `standups.mood` | Mood tracking per standup |
| `standups.work_type` | office / remote / hybrid |
| `standups.est_hours` | Estimated working hours |
| `standups.tags` | Comma-separated tags (#blocked, #on-track) |
| `standups.blocker_resolved` | Mark blocker as resolved |
| `notifications` | In-app bell notification system |
| `kudos` | Peer recognition & shoutouts |
| `announcements` | Admin/manager broadcast messages |
| `one_on_ones` | Manager-employee 1:1 session notes |

### 🔌 New API Routes
| Route | Description |
|---|---|
| `PUT /api/standup/:id` | Edit a submitted standup |
| `PUT /api/standup/:id/resolve-blocker` | Toggle blocker resolved |
| `GET /api/standup/yesterday-template` | Pre-fill from yesterday |
| `GET /api/standup/heatmap` | Calendar heatmap data |
| `GET /api/standup/search?q=` | Full-text search |
| `GET/POST /api/notifications` | In-app notifications |
| `PUT /api/notifications/read-all` | Mark all read |
| `GET/POST/DELETE /api/kudos` | Kudos system |
| `GET/POST/DELETE /api/announcements` | Announcements |
| `GET/POST/DELETE /api/1on1` | 1:1 session notes |
| `GET /api/admin/team-velocity` | Weekly team velocity |
| `GET /api/admin/profile/:id` | Employee profile |
| `GET /api/export/pdf` | HTML/PDF report export |

### 🎨 Frontend Upgrades
| Feature | Description |
|---|---|
| 📊 My Dashboard | Heatmap + stats (like GitHub) |
| 🌟 Kudos Wall | Give & receive peer recognition |
| 📢 Announcements | Broadcast messages with pin support |
| 🔍 Search | Full-text search across all standups |
| 📝 1:1 Notes | Manager-employee session notes |
| 📉 Team Velocity | Weekly standup velocity chart |
| 🔔 Notification Bell | Real-time in-app notifications |
| 👤 Profile Pages | Click any user to see their profile |
| ✏️ Edit Standups | Inline editing from history view |
| 😊 Mood Tracker | Track mood per standup |
| 🏠 Work Type | Office / Remote / Hybrid toggle |
| ⏱ Hours Estimate | Track planned hours per day |
| 🏷️ Tags | #blocked, #on-track, custom tags |
| ✓ Resolve Blockers | Mark blockers as resolved |
| 📋 Pre-fill | Pre-fill standup from yesterday |
| 🌴 Leave Types | Sick / Vacation / WFH / Half-day |
| 😮 More Emoji | 10 reactions (was 5) |
| 📄 PDF Export | HTML report in addition to Excel |
| 🔄 Background Sync | Offline queue with sync on reconnect |
| 🔔 Push Notify | PWA push notification infrastructure |

---

## 📡 Full API Reference

### Auth
```
GET  /api/auth/users
POST /api/auth/login     → {id, password}
POST /api/auth/logout
GET  /api/auth/me
PUT  /api/auth/theme     → {theme}
```

### Standup
```
POST /api/standup/submit              → {completed, planned, blockers, goals, mood, work_type, est_hours, tags}
PUT  /api/standup/:id                 → (same fields, all optional)
PUT  /api/standup/:id/resolve-blocker → toggle resolved
GET  /api/standup/today
GET  /api/standup/yesterday-template
GET  /api/standup/mine
GET  /api/standup/streak
GET  /api/standup/heatmap
GET  /api/standup/feed?date=
GET  /api/standup/search?q=
POST /api/standup/:id/react           → {emoji}
POST /api/standup/:id/comment         → {text}
DEL  /api/standup/comments/:id
```

### Notifications
```
GET /api/notifications
GET /api/notifications/unread-count
PUT /api/notifications/read-all
PUT /api/notifications/:id/read
DEL /api/notifications/:id
```

### Kudos
```
GET  /api/kudos
POST /api/kudos         → {to_user_id, message, emoji}
DEL  /api/kudos/:id
```

### Announcements
```
GET    /api/announcements
POST   /api/announcements     → {title, body, pinned}
PUT    /api/announcements/:id
DELETE /api/announcements/:id
```

### 1:1 Notes
```
GET    /api/1on1
POST   /api/1on1    → {employee_id, date, notes, action_items}
PUT    /api/1on1/:id
DELETE /api/1on1/:id
```

### Admin/Manager
```
GET/POST     /api/admin/teams
PUT/DEL      /api/admin/teams/:id
GET/POST     /api/admin/employees
PUT/DEL      /api/admin/employees/:id
GET/POST     /api/admin/leaves         → now supports leave_type, half_day
DEL          /api/admin/leaves/:id
GET          /api/admin/standups?page=&limit=
GET          /api/admin/missing
GET          /api/admin/analytics
GET          /api/admin/leaderboard
GET          /api/admin/blocker-trends?days=30
GET          /api/admin/org-chart
GET          /api/admin/team-velocity?days=90
GET          /api/admin/profile/:id
```

### Export
```
GET /api/export/excel   → .xlsx download
GET /api/export/pdf     → HTML report (print to PDF)
```

---

## ⚙️ .env
```
PORT=3000
SESSION_SECRET=your_secret_here
NODE_ENV=development
```

---

## 🚢 Deploy
```bash
# Railway / Render / Fly.io
git push origin main
# Set env vars, run: node seed.js (once)
# Start command: node server.js
```
