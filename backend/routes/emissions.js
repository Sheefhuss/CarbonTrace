'use strict';
const express = require('express');
const { body, query, param, validationResult } = require('express-validator');
const { Op } = require('sequelize');
const { sequelize, EmissionEntry, Activity } = require('../models');
const { authenticate } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const calculator = require('../services/emissionCalculator');
const F = require('../utils/emissionFactors');
const G = require('../utils/gamification');
const D = require('../utils/dates');
const logger = require('../utils/logger');
const { createAuditLog } = require('../utils/audit');

const router = express.Router();
router.use(authenticate);

const CATEGORIES = ['housing', 'transport', 'food', 'shopping', 'industrial', 'other'];

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (errors.isEmpty()) return next();
  return res.status(400).json({ error: errors.array()[0].msg, errors: errors.array() });
};

router.get('/catalog', (req, res) => {
  const country = req.user.country || 'IND';
  res.json({
    meta: {
      ...F.meta(country),
      points: {
        perEntry: G.POINTS_PER_ENTRY,
        lowCarbon: G.POINTS_LOW_CARBON,
        lowCarbonThresholdKg: G.LOW_CARBON_THRESHOLD_KG,
        dailyCap: G.DAILY_SCORING_ENTRY_CAP,
      },
    },
    benchmarks: F.benchmarksFor(country),
    activities: F.catalogFor(country),
  });
});

// --------------------------------------------------------------------- list
router.get('/', [
  query('startDate').optional().isDate(),
  query('endDate').optional().isDate(),
  query('category').optional().isIn(CATEGORIES),
  query('limit').optional().isInt({ min: 1, max: 500 }),
  query('offset').optional().isInt({ min: 0 }),
  validate,
], async (req, res, next) => {
  try {
    const { startDate, endDate, category, limit = 200, offset = 0 } = req.query;
    const where = { userId: req.user.id };
    if (category) where.category = category;
    if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date[Op.gte] = startDate;
      if (endDate) where.date[Op.lte] = endDate;
    }
    const { count, rows } = await EmissionEntry.findAndCountAll({
      where,
      include: [{ association: 'activity', attributes: ['name', 'icon', 'unit'], required: false }],
      order: [['date', 'DESC'], ['createdAt', 'DESC']],
      limit: parseInt(limit, 10),
      offset: parseInt(offset, 10),
    });
    res.json({ total: count, data: rows });
  } catch (err) { next(err); }
});

// ------------------------------------------------------------------- create
router.post('/', [
  body('category').isIn(CATEGORIES).withMessage('Invalid category'),
  body('subCategory').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('activitySlug').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('activityId').optional().isUUID(),
  // quantity must be > 0: zero-quantity entries used to earn the +5 low-carbon bonus for free
  body('quantity').isFloat({ gt: 0, max: 10000000 }).withMessage('Quantity must be greater than 0').toFloat(),
  body('unit').optional().isString().trim().isLength({ max: 20 }),
  body('date').optional().matches(/^\d{4}-\d{2}-\d{2}$/).isISO8601({ strict: true }).withMessage('Date must be YYYY-MM-DD'),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 500 }),
  body('scope').optional({ nullable: true }).isIn(['scope1', 'scope2', 'scope3']),
  validate,
], async (req, res, next) => {
  try {
    const { activitySlug, activityId, category, subCategory, quantity, unit, date, notes, scope } = req.body;
    if (!subCategory && !activitySlug && !activityId) throw new AppError('Choose an activity', 400);

    const country = req.user.country || 'IND';
    const today = D.todayYmd();
    const entryDate = date || today;
    if (entryDate > D.addDays(today, 1)) throw new AppError('Date cannot be in the future', 400);
    if (entryDate < D.addDays(today, -366)) throw new AppError('Date is more than a year ago', 400);

    let activityModel = null;
    if (activityId) activityModel = await Activity.findByPk(activityId);
    else if (activitySlug) activityModel = await Activity.findOne({ where: { slug: activitySlug } });

    let calc;
    try {
      calc = await calculator.calculate({ activitySlug, subCategory, quantity, unit, country, activityModel });
    } catch (err) {
      // No more silent 0.5 kg/unit fallback: an unknown activity is a client error.
      logger.warn(`Emission calc failed for "${subCategory || activitySlug}": ${err.message}`);
      throw new AppError(err.message, 400);
    }
    if (calc.category && calc.category !== category) {
      throw new AppError(`"${subCategory || activitySlug}" belongs to category "${calc.category}"`, 400);
    }
    if (calc.maxQuantity && quantity > calc.maxQuantity) {
      throw new AppError(`Quantity is too large (max ${calc.maxQuantity} ${calc.unit})`, 400);
    }

    const result = await sequelize.transaction(async (t) => {
      let pointsEarned = 0;
      let bonusReason = null;
      let dailyCapReached = false;

      const inWindow = entryDate >= D.addDays(today, -G.SCORING_WINDOW_DAYS);
      if (inWindow) {
        const scored = await EmissionEntry.count({
          where: { userId: req.user.id, date: entryDate, pointsAwarded: { [Op.gt]: 0 } },
          transaction: t,
        });
        if (scored < G.DAILY_SCORING_ENTRY_CAP) {
          pointsEarned = G.POINTS_PER_ENTRY;
          if (calc.co2eKg <= G.LOW_CARBON_THRESHOLD_KG) {
            pointsEarned += G.POINTS_LOW_CARBON;
            bonusReason = 'low_carbon_bonus';
          }
        } else {
          dailyCapReached = true;
        }
      }

      const entry = await EmissionEntry.create({
        userId: req.user.id,
        activityId: activityModel?.id || null,
        category,
        subCategory: subCategory || activitySlug || null,
        scope: scope || null,
        quantity,
        unit: calc.unit || unit || 'unit',
        emissionFactor: calc.emissionFactor,
        co2eKg: calc.co2eKg,
        factorSource: `${calc.source}: ${calc.factorRef}`.slice(0, 255),
        pointsAwarded: pointsEarned,
        date: entryDate,
        notes: notes || null,
      }, { transaction: t });

      if (pointsEarned > 0) {
        await req.user.update(
          { points: sequelize.literal(`COALESCE("points", 0) + ${Number(pointsEarned)}`) },
          { transaction: t }
        );
      }
      return { entry, pointsEarned, bonusReason, dailyCapReached };
    });

    await createAuditLog(req.user.id, 'emission_created', 'EmissionEntry', result.entry.id,
      { co2eKg: calc.co2eKg, pointsEarned: result.pointsEarned, factor: calc.emissionFactor, source: calc.source }, req);

    res.status(201).json(result);
  } catch (err) { next(err); }
});

// quiz
router.post('/estimate', [
  body('householdSize').optional().isInt({ min: 1, max: 20 }).toInt(),
  body('homeSqm').optional().isFloat({ min: 10, max: 1000 }).toFloat(),
  body('electricityKwhPerMonth').optional().isFloat({ min: 0, max: 5000 }).toFloat(),
  body('heatingType').optional().isIn(['gas', 'electric', 'heat_pump', 'none']),
  body('carType').optional().isIn(['petrol', 'diesel', 'hybrid', 'electric', 'none']),
  body('kmPerWeek').optional().isFloat({ min: 0, max: 5000 }).toFloat(),
  body('flightsPerYear').optional().isFloat({ min: 0, max: 100 }).toFloat(),
  body('avgFlightKm').optional().isFloat({ min: 0, max: 20000 }).toFloat(),
  body('meatDaysPerWeek').optional().isInt({ min: 0, max: 7 }).toInt(),
  body('shoppingBudgetMonthly').optional().isFloat({ min: 0, max: 10000000 }).toFloat(),
  body('currency').optional().isIn(['INR', 'USD']),
  validate,
], async (req, res, next) => {
  try {
    const baseline = calculator.estimateBaseline({ ...req.body, country: req.user.country || 'IND' });
    await req.user.update({ baselineFootprint: baseline.totalKgPerYear });
    await createAuditLog(req.user.id, 'quiz_completed', 'User', req.user.id, { baseline: baseline.totalKgPerYear }, req);
    res.json(baseline);
  } catch (err) { next(err); }
});

//  delete
router.delete('/:id', [param('id').isUUID().withMessage('Invalid entry id'), validate], async (req, res, next) => {
  try {
    await sequelize.transaction(async (t) => {
      const entry = await EmissionEntry.findOne({ where: { id: req.params.id, userId: req.user.id }, transaction: t });
      if (!entry) throw new AppError('Entry not found', 404);
      const awarded = Number(entry.pointsAwarded) || 0;
      await entry.destroy({ transaction: t });
      if (awarded > 0) {
        // Deleting an entry takes its points back (log -> delete -> relog farming).
        await req.user.update(
          { points: sequelize.literal(`GREATEST(COALESCE("points", 0) - ${awarded}, 0)`) },
          { transaction: t }
        );
      }
    });
    await createAuditLog(req.user.id, 'emission_deleted', 'EmissionEntry', req.params.id, {}, req);
    res.json({ message: 'Entry deleted' });
  } catch (err) { next(err); }
});

// monthly summary
router.get('/monthly-summary', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const today = D.todayYmd();
    const months = [];
    for (let i = 5; i >= 0; i--) months.push(D.monthRange(i, today));

    const results = await Promise.all(months.map(async (m) => {
      const total = await EmissionEntry.sum('co2eKg', { where: { userId, date: { [Op.between]: [m.start, m.end] } } });
      return { month: m.label, kg: total || 0 };
    }));
    res.json(results);
  } catch (err) { next(err); }
});

module.exports = router;
