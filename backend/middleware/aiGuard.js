'use strict';
const { fn, col, Op } = require('sequelize');
const { EmissionEntry } = require('../models');
const { buildSystemPrompt } = require('../utils/carbonBotPrompt');
const F = require('../utils/emissionFactors');
const D = require('../utils/dates');

const MAX_MESSAGES = 8;
const MAX_CHARS = 1000;
const CATEGORIES = ['housing', 'transport', 'food', 'shopping', 'industrial', 'other'];
const bad = (res, msg) => res.status(400).json({ error: msg, message: msg });
const field = (a) => EmissionEntry.rawAttributes[a].field;

async function monthlyStats(userId) {
  const rows = await EmissionEntry.findAll({
    attributes: ['category', [fn('SUM', col(field('co2eKg'))), 'kg']],
    where: { userId, date: { [Op.gte]: D.monthStart(D.todayYmd()) } },
    group: [field('category')],
    raw: true,
  });
  const monthlyKg = rows.reduce((s, r) => s + (Number(r.kg) || 0), 0);
  const top = [...rows].sort((a, b) => Number(b.kg) - Number(a.kg))[0];
  const totalLogs = await EmissionEntry.count({ where: { userId } }); // true count (the client list is capped at 200)
  return { monthlyKg, topCategory: top?.category || null, totalLogs };
}

async function aiGuard(req, res, next) {
  try {
    if (req.method !== 'POST') return next();

    if ((req.path === '/chat' || req.path === '/tips') && req.user?.aiCoachingEnabled === false) {
      return res.status(403).json({ error: 'AI_DISABLED', message: 'AI coaching is turned off for this account' });
    }

    if (req.path === '/chat') {
      const raw = Array.isArray(req.body?.messages) ? req.body.messages : null;
      if (!raw) return bad(res, 'messages must be an array');
      const messages = raw
        .filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string' && m.content.trim())
        .slice(-MAX_MESSAGES)
        .map((m) => ({ role: m.role, content: m.content.trim().slice(0, MAX_CHARS) }));
      if (!messages.length || messages[messages.length - 1].role !== 'user') return bad(res, 'Last message must be from the user');

      req.body = { messages, system: buildSystemPrompt(req.user, await monthlyStats(req.user.id)) };
      return next();
    }

    if (req.path === '/tips') {
      const b = req.body || {};
      const num = (v, max) => { const n = Number(v); return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), max) : 0; };
      req.body = {
        totalKg: num(b.totalKg, 1e7),
        topSources: (Array.isArray(b.topSources) ? b.topSources : []).slice(0, 3)
          .filter((s) => CATEGORIES.includes(s?.category))
          .map((s) => ({ category: s.category, kg: num(s.kg, 1e7) })),
        streakDays: num(b.streakDays, 3650),
        country: F.countryName(req.user.country), // "India", not the stored code "IND"
      };
      return next();
    }
    return next();
  } catch (err) { return next(err); }
}

module.exports = { aiGuard };