const rateLimit = require('express-rate-limit');

// Limiter for authentication routes (login, register, forgot/reset password)
// Limits to 20 requests per 15 minutes per IP to prevent brute-force attacks.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  message: {
    error: 'Too many attempts from this IP. Please try again in 15 minutes.'
  }
});

// General limiter for other API endpoints to protect against general DoS/flooding
// Limits to 150 requests per 15 minutes per IP.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 150,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests. Please try again later.'
  }
});

module.exports = {
  authLimiter,
  apiLimiter
};
