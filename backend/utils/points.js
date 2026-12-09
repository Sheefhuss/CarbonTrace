'use strict';
const { literal } = require('sequelize');
const { User } = require('../models');
const D = require('./dates');

async function adjustPoints(user, delta, { transaction, applyToWeek = true } = {}) {
  if (!Number.isInteger(delta) || delta === 0) return;
  const colName = (attr) => User.rawAttributes[attr].field; // respects underscored column naming
  const bump = (attr) => literal(`GREATEST(COALESCE("${colName(attr)}", 0) + ${delta}, 0)`);

  const patch = { points: bump('points') };
  if (applyToWeek) {
    const monday = D.weekStart(D.todayYmd());
    const needsReset = !user.lastWeeklyReset || String(user.lastWeeklyReset) < monday;
    patch.weeklyPoints = needsReset ? Math.max(delta, 0) : bump('weeklyPoints');
    if (needsReset) patch.lastWeeklyReset = monday;
  }
  await user.update(patch, { transaction });
}

module.exports = { adjustPoints };
