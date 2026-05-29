const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const pool = require('../config/db');


// =========================
// REGISTER
// =========================
const register = async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email and password are required.' });
  }

  try {
    const existing = await pool.query(
      'SELECT id FROM users WHERE email = $1',
      [email]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Email already registered.' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const role = 'user'; // Strictly register as standard user. Admin promotions must go through database seed or existing admin dashboards.

    const result = await pool.query(
      `INSERT INTO users (name, email, password, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, role, created_at`,
      [name, email, hashedPassword, role]
    );

    const user = result.rows[0];

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(201).json({
      message: 'Registration successful.',
      token,
      user
    });

  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Server error during registration.' });
  }
};


// =========================
// LOGIN
// =========================
const login = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const result = await pool.query(
      'SELECT * FROM users WHERE email = $1',
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = result.rows[0];

    let isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch && password === user.password) {
      isMatch = true;

      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(password, salt);

      await pool.query(
        'UPDATE users SET password = $1 WHERE id = $2',
        [hashedPassword, user.id]
      );
    }

    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    const { password: _, ...safeUser } = user;

    return res.json({
      message: 'Login successful.',
      token,
      user: safeUser
    });

  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Server error during login.' });
  }
};


// =========================
// GET CURRENT USER (PROFILE)
// =========================
const getMe = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, role, avatar_url, phone, student_id, created_at
       FROM users
       WHERE id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const user = result.rows[0];

    const [lostCount, foundCount, claimsCount] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM lost_items WHERE user_id=$1', [req.user.id]),
      pool.query('SELECT COUNT(*) FROM found_items WHERE user_id=$1', [req.user.id]),
      pool.query('SELECT COUNT(*) FROM claims WHERE user_id=$1', [req.user.id])
    ]);

    user.stats = {
      lost: parseInt(lostCount.rows[0].count),
      found: parseInt(foundCount.rows[0].count),
      claims: parseInt(claimsCount.rows[0].count)
    };

    return res.json({ user });

  } catch (err) {
    console.error('GetMe error:', err);
    return res.status(500).json({ error: 'Server error.' });
  }
};


// =========================
// UPDATE PROFILE
// =========================
const updateProfile = async (req, res) => {
  const { name, avatar_url, phone, student_id } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  try {
    const result = await pool.query(
      `UPDATE users
       SET name = $1, avatar_url = $2, phone = $3, student_id = $4
       WHERE id = $5
       RETURNING id, name, email, role, avatar_url, phone, student_id, created_at`,
      [name, avatar_url || null, phone || null, student_id || null, req.user.id]
    );

    return res.json({
      message: 'Profile updated successfully.',
      user: result.rows[0]
    });

  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
};


// =========================
// FORGOT PASSWORD
// =========================
const forgotPassword = async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email is required.' });
  }

  try {
    const user = await pool.query(
      'SELECT * FROM users WHERE email=$1',
      [email]
    );

    if (user.rows.length === 0) {
      return res.json({ message: 'If an account exists, a reset link has been sent.' });
    }

    const token = crypto.randomBytes(32).toString('hex');

    await pool.query(
      `UPDATE users
       SET reset_token=$1,
           reset_token_expiry=NOW() + INTERVAL '15 minutes'
       WHERE email=$2`,
      [token, email]
    );

    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 587,
      secure: false,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
      },
      tls: {
        rejectUnauthorized: false
      }
    });
    const resetLink = `http://localhost:5173/reset-password/${token}`;

    await transporter.sendMail({
      from: `"Trace Hub" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: 'Password Reset',
      html: `<a href="${resetLink}">Reset Password</a>`
    });

    return res.json({ message: 'Reset link sent if account exists.' });

  } catch (err) {
    console.error('Forgot password error:', err);
    return res.status(500).json({ error: 'Server error.' });
  }
};


// =========================
// RESET PASSWORD
// =========================
const resetPassword = async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;

  if (!password) {
    return res.status(400).json({ error: 'Password required.' });
  }

  try {
    const userResult = await pool.query(
      `SELECT * FROM users
       WHERE reset_token=$1
       AND reset_token_expiry > NOW()`,
      [token]
    );

    if (userResult.rows.length === 0) {
      return res.status(400).json({ error: 'Invalid or expired token.' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    await pool.query(
      `UPDATE users
       SET password=$1,
           reset_token=NULL,
           reset_token_expiry=NULL
       WHERE reset_token=$2`,
      [hashedPassword, token]
    );

    return res.json({ message: 'Password reset successful.' });

  } catch (err) {
    console.error('Reset password error:', err);
    return res.status(500).json({ error: 'Server error.' });
  }
};


// =========================
// EXPORTS
// =========================
module.exports = {
  register,
  login,
  getMe,
  updateProfile,
  forgotPassword,
  resetPassword
};