require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');

const app = express();

// SECURITY: Remove X-Powered-By header
app.disable('x-powered-by');

// SECURITY: Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// SECURITY: Body size limits to prevent DoS
app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: true, limit: '50kb' }));

// SECURITY: Session hardening
app.use(session({
  secret: process.env.SESSION_SECRET || (() => { throw new Error('SESSION_SECRET env var required'); })(),
  resave: false,
  saveUninitialized: false,
  name: 'sid', // don't expose default connect.sid name
  cookie: {
    maxAge: 8 * 60 * 60 * 1000,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax'
  }
}));

app.use(express.static(path.join(__dirname, 'public')));
app.use('/api/auth',          require('./routes/auth'));
app.use('/api/standup',       require('./routes/standup'));
app.use('/api/admin',         require('./routes/admin'));
app.use('/api/export',        require('./routes/export'));
app.use('/api/notifications', require('./routes/notifications'));

// SECURITY: SPA fallback only for non-API routes
app.get('*', function(req, res) {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// SECURITY: Global error handler — never leak stack traces
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, function() {
  console.log(`Standup Pro running at http://localhost:${PORT}`);
  console.log('First time setup: node seed.js');
});
