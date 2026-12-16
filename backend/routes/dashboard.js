'use strict';
const express = require('express');
const { Op, fn, col } = require('sequelize');
const { EmissionEntry, User } = require('../models');
const { authenticate } = require('../middleware/auth');
const F = require('../utils/emissionFactors');
const D = require('../utils/dates');

const router = express.Router();
router.use(authenticate);

const field = (a) => EmissionEntry.rawAttributes[a].field;
const sumKg = () => fn('SUM', col(field('co2eKg')));
const num = (v) => Number(v) || 0;
const pct = (a, b) => Math.round(((a - b) / b) * 100);

const SCORING = { activityCap: 60, streakCap: 40, badgeCap: 30, offsetCap: 20, reductionCap: 30, efficiencyCap: 20, minActiveEntries30d: 3 };
router.get('/summary', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const today = D.todayYmd();
    const startOfMonth = D.monthStart(today);
    const startOfYear = `${today.slice(0, 4)}-01-01`;
    const startOf30 = D.addDays(today, -30);
    const last = D.monthRange(1, today);
    const trendStart = D.monthRange(11, today).start;

    const [monthTotal, yearTotal, lastMonthTotal] = await Promise.all([
      EmissionEntry.sum('co2eKg', { where: { userId, date: { [Op.gte]: startOfMonth } } }),
      EmissionEntry.sum('co2eKg', { where: { userId, date: { [Op.gte]: startOfYear } } }),
      EmissionEntry.sum('co2eKg', { where: { userId, date: { [Op.between]: [last.start, last.end] } } }),
    ]);

    const byCategory = await EmissionEntry.findAll({
      attributes: ['category', [sumKg(), 'total']],
      where: { userId, date: { [Op.gte]: startOf30 } },
      group: [field('category')],
      raw: true,
    });

    const dailyTrend = (await EmissionEntry.findAll({
      attributes: ['date', [sumKg(), 'total']],
      where: { userId, date: { [Op.gte]: startOf30 } },
      group: [field('date')],
      order: [[col(field('date')), 'ASC']],
      raw: true,
    })).map((r) => ({ date: r.date, total: num(r.total) }));

    const monthExpr = fn('TO_CHAR', col(field('date')), 'YYYY-MM');
    const monthlyTrend = (await EmissionEntry.findAll({
      attributes: [[monthExpr, 'month'], [sumKg(), 'total']],
      where: { userId, date: { [Op.gte]: trendStart } },
      group: [monthExpr],
      order: [[monthExpr, 'ASC']],
      raw: true,
    })).map((r) => ({ month: r.month, total: num(r.total) }));

    const b = F.benchmarksFor(req.user.country);
    const monthKg = monthTotal || 0;
    // Run-rate projection (x12 on a partial month badly under-projects early in the month).
    const daysElapsed = Number(today.slice(8)) || 1;
    const projectedAnnual = monthKg > 0 ? Math.round((monthKg / daysElapsed) * 365) : null;
    const onTrack = projectedAnnual !== null ? projectedAnnual <= F.BENCHMARKS.targetYearKg : null;

    res.json({
      monthTotal: monthKg,
      yearTotal: yearTotal || 0,
      lastMonthTotal: lastMonthTotal || 0,
      monthChange: lastMonthTotal > 0 ? pct(monthKg, lastMonthTotal) : null,
      projectedAnnual,
      byCategory,
      dailyTrend,
      monthlyTrend,
      benchmarks: {
        basis: b.basis,
        targetLabel: b.targetLabel,
        targetMonthly: b.targetKgPerMonth,
        countryAvgMonthly: b.countryKgPerMonth,
        worldAvgMonthly: b.worldKgPerMonth,
        vsCountry: monthKg > 0 ? pct(monthKg, b.countryKgPerMonth) : null,
        vsWorld: monthKg > 0 ? pct(monthKg, b.worldKgPerMonth) : null,
        isOnTrackFor2030: onTrack,
        // Deprecated aliases so IndividualDashboard.jsx keeps working until it is updated:
        parisTargetMonthly: b.targetKgPerMonth,
        isParisSafe: onTrack,
      },
      gamification: {
        streak: req.user.streakDays || 0,
        longestStreak: req.user.longestStreak || 0,
        points: req.user.points || 0,
        weeklyPoints: req.user.weeklyPoints || 0,
        totalOffsetKg: req.user.totalOffsetKg || 0,
        earnedBadges: req.user.earnedBadges || [],
        weeklyGoalKg: req.user.weeklyGoalKg || null,
      },
    });
  } catch (err) { next(err); }
});

const groupByUser = async (agg, where) => {
  const rows = await EmissionEntry.findAll({
    attributes: ['userId', [agg, 'v']],
    where,
    group: [field('userId')],
    raw: true,
  });
  return Object.fromEntries(rows.map((r) => [r.userId, num(r.v)]));
};

router.get('/leaderboard', async (req, res, next) => {
  try {
    const today = D.todayYmd();
    const daysElapsed = Number(today.slice(8)) || 1;
    const daysThisMonth = D.daysInMonth(today);
    const last = D.monthRange(1, today);
    const daysLastMonth = D.daysInMonth(last.start);

    // Global and friends visibility are separate settings. You are always included for your own view.
    const users = await User.unscoped().findAll({
      where: { role: 'individual', [Op.or]: [{ leaderboardOptIn: true }, { friendsRankingOptIn: true }, { id: req.user.id }] },
      attributes: ['id', 'leaderboardOptIn', 'friendsRankingOptIn', 'username', 'avatarIndex', 'country', 'points', 'weeklyPoints',
        'streakDays', 'longestStreak', 'totalOffsetKg', 'earnedBadges', 'lastActiveDate', 'createdAt'],
    });

    const [activityMap, monthMap, lastMonthMap] = await Promise.all([
      groupByUser(fn('COUNT', col(field('id'))), { date: { [Op.gte]: D.addDays(today, -30) } }),
      groupByUser(sumKg(), { date: { [Op.gte]: D.monthStart(today) } }),
      groupByUser(sumKg(), { date: { [Op.between]: [last.start, last.end] } }),
    ]);

    const scored = users.map((u) => {
      const activityCount = activityMap[u.id] || 0;
      const monthKg = monthMap[u.id] || 0;
      const lastMonthKg = lastMonthMap[u.id] || 0;
      const avgMonthly = F.benchmarksFor(u.country).countryKgPerMonth;

      const activityScore = Math.min(activityCount * 3, SCORING.activityCap);
      const streakScore = Math.min((u.streakDays || 0) * 2, SCORING.streakCap);
      const badgeScore = Math.min((u.earnedBadges?.length || 0) * 5, SCORING.badgeCap);
      const offsetScore = Math.min((u.totalOffsetKg || 0) / 10, SCORING.offsetCap);

      let reductionScore = 0;
      if (monthKg > 0 && lastMonthKg > 0) {
        const nowDaily = monthKg / daysElapsed;
        const prevDaily = lastMonthKg / daysLastMonth;
        reductionScore = Math.max(0, Math.min(((prevDaily - nowDaily) / prevDaily) * 100, SCORING.reductionCap));
      }
      let efficiencyScore = 0;
      if (monthKg > 0) {
        const projectedMonth = (monthKg / daysElapsed) * daysThisMonth;
        efficiencyScore = Math.max(0, Math.min(((avgMonthly - projectedMonth) / avgMonthly) * 100, SCORING.efficiencyCap));
      }

      const isActive = activityCount >= SCORING.minActiveEntries30d;
      const score = isActive
        ? Math.round(activityScore + streakScore + badgeScore + offsetScore + reductionScore + efficiencyScore)
        : Math.round((activityScore + streakScore) * 0.3);

      return {
        id: u.id, inGlobal: u.leaderboardOptIn === true, inFriends: u.friendsRankingOptIn === true, username: u.username, avatarIndex: u.avatarIndex ?? 0,
        points: u.points || 0, weeklyPoints: u.weeklyPoints || 0, streakDays: u.streakDays || 0,
        score, isYou: u.id === req.user.id,
      };
    });

    scored.sort((a, b) => b.score - a.score || b.points - a.points);
    const rank = (list) => list.map(({ inGlobal, inFriends, ...u }, i) => ({ ...u, rank: i + 1 }));
    const friendIds = new Set(req.user.friends || []);
    const global = rank(scored.filter((u) => u.inGlobal));
    const yourEntry = global.find((u) => u.isYou) || null;
    res.json({
      leaderboard: global.slice(0, 20),
      friendsLeaderboard: rank(scored.filter((u) => u.isYou || (u.inFriends && friendIds.has(u.id)))),
      yourRank: yourEntry?.rank || null,
      yourEntry,
      scoring: SCORING,
    });
  } catch (err) { next(err); }
});

//weekly report
router.get('/weekly-report', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const today = D.todayYmd();
    const weekStart = D.weekStart(today); 
    const lastStart = D.addDays(weekStart, -7);
    const lastEnd = D.addDays(weekStart, -1);
    const daysElapsed = Math.round((Date.parse(today) - Date.parse(weekStart)) / 86400000) + 1;
    const lastSameSpanEnd = D.addDays(lastStart, daysElapsed - 1);

    const [thisWeek, lastWeek, lastWeekSameSpan] = await Promise.all([
      EmissionEntry.sum('co2eKg', { where: { userId, date: { [Op.gte]: weekStart } } }),
      EmissionEntry.sum('co2eKg', { where: { userId, date: { [Op.between]: [lastStart, lastEnd] } } }),
      EmissionEntry.sum('co2eKg', { where: { userId, date: { [Op.between]: [lastStart, lastSameSpanEnd] } } }),
    ]);

    const dailyBreakdown = await EmissionEntry.findAll({
      attributes: ['date', 'category', [sumKg(), 'total']],
      where: { userId, date: { [Op.gte]: weekStart } },
      group: [field('date'), field('category')],
      order: [[col(field('date')), 'ASC']],
      raw: true,
    });

    const goal = req.user.weeklyGoalKg || null;
    res.json({
      weekStart,
      thisWeekKg: thisWeek || 0,
      lastWeekKg: lastWeek || 0,

      weeklyChange: lastWeekSameSpan > 0 ? pct(thisWeek || 0, lastWeekSameSpan) : null,
      dailyBreakdown,
      weeklyGoalKg: goal,
      onTrackForGoal: goal ? (thisWeek || 0) <= goal : null,
    });
  } catch (err) { next(err); }
});

const buildTipLibrary = (country) => {
  const fac = Object.fromEntries(F.catalogFor(country).map((a) => [a.value, a.factor]));
  const petrol = fac['Personal Car (Gasoline)'];
  const kg = (x) => Math.round(x);
  return {
    transport: [
      { tip: 'Take the bus instead of driving once a week', icon: '🚌', difficulty: 'easy',
        savingKgPerYear: kg(52 * 20 * (petrol - fac['Bus / Public Transit'])), assumption: '20 km trip, once a week' },
      { tip: 'Switch to an electric car', icon: '⚡', difficulty: 'hard',
        savingKgPerYear: kg(10000 * (petrol - fac['Personal Car (EV)'])), assumption: '10,000 km per year' },
      { tip: 'Take the train instead of flying for short trips', icon: '🚆', difficulty: 'medium',
        savingKgPerYear: kg(4 * 500 * (fac['Flight (Domestic)'] - fac['Train / Metro'])), assumption: 'four 500 km trips per year' },
    ],
    food: [
      { tip: 'Swap one mutton meal a week for dal, rice and sabzi', icon: '🥗', difficulty: 'easy',
        savingKgPerYear: kg(52 * (fac['Heavy Meat (Mutton)'] - fac['Vegetarian (Standard Dal / Rice / Sabzi)'])), assumption: 'one meal per week' },
      { tip: 'Swap one mutton meal a week for chicken or fish', icon: '🍗', difficulty: 'medium',
        savingKgPerYear: kg(52 * (fac['Heavy Meat (Mutton)'] - fac['White Meat (Chicken / Fish / Seafood)'])), assumption: 'one meal per week' },
    ],
    shopping: [
      { tip: 'Buy second-hand or repair clothing', icon: '👕', difficulty: 'easy',
        savingKgPerYear: kg(10000 * fac['Clothing / Fast Fashion']), assumption: '₹10,000 less new clothing per year' },
      { tip: 'Repair or buy refurbished electronics', icon: '🔧', difficulty: 'medium',
        savingKgPerYear: kg(20000 * fac['Electronics']), assumption: '₹20,000 less new electronics per year' },
    ],
    housing: [
      { tip: 'Cut 50 kWh a month (efficient AC settings, 5-star appliances)', icon: '💡', difficulty: 'easy',
        savingKgPerYear: kg(600 * fac['Electricity (Grid)']), assumption: '50 kWh per month' },
      { tip: 'Install rooftop solar', icon: '☀️', difficulty: 'hard',
        savingKgPerYear: kg(1400 * fac['Electricity (Grid)']), assumption: '1 kW system generating about 1,400 kWh per year' },
    ],
  };
};

router.get('/tips', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const startOf30 = D.addDays(D.todayYmd(), -30);
    const totalExpr = sumKg();
    const topCategories = await EmissionEntry.findAll({
      attributes: ['category', [totalExpr, 'total']],
      where: { userId, date: { [Op.gte]: startOf30 } },
      group: [field('category')],
      order: [[totalExpr, 'DESC']],
      limit: 3,
      raw: true,
    });
    const lib = buildTipLibrary(req.user.country);
    res.json({ tips: topCategories.flatMap(({ category }) => lib[category] || []), topCategories });
  } catch (err) { next(err); }
});

module.exports = router;