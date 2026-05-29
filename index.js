const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 5000;

// ─── Middleware ───────────────────────────────────────────────
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());

// Serve uploaded images as static files
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ─── Routes ──────────────────────────────────────────────────
app.use('/api/auth',          require('./routes/auth.routes'));
app.use('/api/lost',          require('./routes/lost.routes'));
app.use('/api/found',         require('./routes/found.routes'));
app.use('/api/matches',       require('./routes/match.routes'));
app.use('/api/claims',        require('./routes/claim.routes'));
app.use('/api/notifications', require('./routes/notification.routes'));
app.use('/api/admin',         require('./routes/admin.routes'));
app.use('/api/all',           require('./routes/all.routes'));

// ─── Health Check ─────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({ message: '🔍 Trace Hub API is running!' });
});

// ─── DB Status ────────────────────────────────────────────────
app.get('/api/status', async (req, res) => {
  try {
    const pool = require('./config/db');
    const result = await pool.query('SELECT NOW()');
    res.json({
      status: 'success',
      message: 'Backend is running and connected to DB!',
      timestamp: result.rows[0].now,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database connection failed' });
  }
});

// ─── Global Error Handler ─────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.message);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

// ─── Start Server & Background Jobs ─────────────────────────────
if (process.env.NODE_ENV !== 'production') {
  app.listen(port, () => {
    console.log(`🚀 Server running on port ${port}`);
    
    // Start background job for cleaning up stale claims (runs every 12 hours)
    const { cleanupStaleClaims } = require('./controllers/claim.controller');
    setInterval(() => {
      console.log('Running background job: cleaning up stale claims...');
      cleanupStaleClaims();
    }, 12 * 60 * 60 * 1000); // 12 hours
    
    // Run once immediately on startup
    cleanupStaleClaims();
  });
}

module.exports = app;
