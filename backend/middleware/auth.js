'use strict';
const jwt = require('jsonwebtoken');
const { User } = require('../models');

const COOKIE_NAME = process.env.AUTH_COOKIE_NAME || 'ct_token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const fail = (res, status, msg) => res.status(status).json({ error: msg, message: msg });

const parseCookies = (header = '') => {
  const out = {};
  String(header).split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 1) return;
    try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* skip bad cookie */ }
  });
  return out;
};
const tokenFromCookieHeader = (header) => parseCookies(header)[COOKIE_NAME] || null;

const durationMs = (v = '7d') => {
  const m = /^(\d+)\s*([smhd])$/.exec(String(v));
  if (!m) return 7 * 24 * 3600 * 1000;
  return Number(m[1]) * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2]];
};

const cookieOptions = () => {
  const sameSite = (process.env.COOKIE_SAMESITE || 'lax').toLowerCase();
  return {
    httpOnly: true, 
    secure: process.env.NODE_ENV === 'production' || sameSite === 'none',
    sameSite,
    maxAge: durationMs(process.env.JWT_EXPIRES_IN),
    path: '/',
  };
};
const issueAuthCookie = (res, token) => res.cookie(COOKIE_NAME, token, cookieOptions());
const clearAuthCookie = (res) => res.clearCookie(COOKIE_NAME, { ...cookieOptions(), maxAge: undefined });

const authenticate = async (req, res, next) => {
  try {
    let token = tokenFromCookieHeader(req.headers.cookie);
    let via = token ? 'cookie' : null;
    if (!token) {
      const h = req.headers.authorization;
      if (h && h.startsWith('Bearer ')) { token = h.split(' ')[1]; via = 'bearer'; } 
    }
    if (!token) return fail(res, 401, 'Authentication required. Please log in.');

    if (via === 'cookie' && !SAFE_METHODS.has(req.method)) {
      const origin = req.headers.origin;
      if (origin && process.env.FRONTEND_URL && origin !== process.env.FRONTEND_URL) return fail(res, 403, 'Origin not allowed.');
      if (req.headers['x-requested-with'] !== 'XMLHttpRequest') return fail(res, 403, 'Missing request header.');
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (decoded.purpose) return fail(res, 401, 'Invalid token type.'); // e.g. 5-minute socket tokens are not API credentials
    const user = await User.findByPk(decoded.id);
    if (!user) return fail(res, 401, 'User not found.');

    req.user = user;
    req.authVia = via;
    next();
  } catch {
    return fail(res, 401, 'Invalid or expired token.');
  }
};

const requireRole = (roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return fail(res, 403, 'Forbidden: You do not have permission to do this.');
  next();
};

module.exports = { authenticate, requireRole, issueAuthCookie, clearAuthCookie, tokenFromCookieHeader, COOKIE_NAME };
