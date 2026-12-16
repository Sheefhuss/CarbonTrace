'use strict';
const rateLimit = require('express-rate-limit');

const make = (windowMs, max, keyGenerator) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    ...(keyGenerator && { keyGenerator }),
    handler: (req, res) => {
      const msg = 'Too many requests. Please try again later.';
      res.status(429).json({ error: msg, message: msg });
    },
  });

module.exports = {
  authLimiter: make(15 * 60 * 1000, 20),
  resetLimiter: make(60 * 60 * 1000, 5),
  aiLimiter: make(60 * 60 * 1000, 60, (req) => String(req.user?.id ?? 'anonymous')),
};