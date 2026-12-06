'use strict';
const axios = require('axios');
const logger = require('../utils/logger');
const F = require('../utils/emissionFactors');

const toNum = (x) => (x === null || x === undefined || x === '' ? NaN : Number(x));
const usable = (x) => Number.isFinite(x) && x >= 0; 
const clampNum = (v, def, min, max) => {
  const n = toNum(v);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : def;
};

const CLIMATIQ_REGION = { IND: 'IN', USA: 'US', GBR: 'GB', FRA: 'FR', NOR: 'NO' };
const CLIMATIQ_PARAMS = {
  kwh: { energy: 1, energy_unit: 'kWh' },
  km: { distance: 1, distance_unit: 'km' },
  kg: { weight: 1, weight_unit: 'kg' },
  litre: { volume: 1, volume_unit: 'l' },
};

class EmissionCalculatorService {
  async calculate({ activitySlug, subCategory, quantity, unit, country = 'IND', activityModel = null }) {
    const qty = toNum(quantity);
    if (!usable(qty)) throw new Error('Quantity must be a non-negative number');

    const cc = F.normaliseCountry(country);
    const label = subCategory || activitySlug;
    let factor = NaN;
    let source = null;
    let factorRef = null;
    let resolvedUnit = unit;
    let category = null;
    let maxQuantity = null;

    const item = F.findActivity(subCategory) || F.findActivity(activitySlug);
    if (item) {
      factor = F.factorOf(item, cc);
      source = 'catalog';
      factorRef = item.source;
      resolvedUnit = item.unit; 
      category = item.category;
      maxQuantity = item.maxQuantity;
    }

    if (!usable(factor) && activityModel) {
      const regional = toNum(activityModel.regionalFactors?.[cc] ?? activityModel.regionalFactors?.[country]);
      if (usable(regional)) { factor = regional; source = 'db_regional'; factorRef = `Activity DB (${cc})`; }
    }
    if (!usable(factor) && activityModel) {
      const global = toNum(activityModel.emissionFactor);
      if (usable(global)) { factor = global; source = 'db_global'; factorRef = 'Activity DB (global)'; }
    }
    if (!usable(factor)) {
      const legacy = this.getLocalFactor(activitySlug || subCategory, cc);
      if (usable(legacy)) { factor = legacy; source = 'local_legacy'; factorRef = 'Legacy slug map (not re-verified)'; }
    }
    if (!usable(factor) && activityModel?.climatiqActivityId) {
      try {
        const live = await this.fetchClimatiqFactor(activityModel.climatiqActivityId, cc, unit);
        if (live && usable(live.factor)) { factor = live.factor; source = 'climatiq'; factorRef = 'Climatiq API'; }
      } catch (err) {
        logger.warn(`Climatiq API failed for ${label}: ${err.message}`);
      }
    }

    if (!usable(factor)) throw new Error(`No emission factor found for activity: ${label}`);

    const co2eKg = Math.round(qty * factor * 1000) / 1000;
    return { co2eKg, emissionFactor: factor, source, factorRef, unit: resolvedUnit, category, maxQuantity };
  }
  async bulkCalculate(entries) {
    const settled = await Promise.allSettled(entries.map((e) => this.calculate(e)));
    const results = [];
    const errors = [];
    settled.forEach((s, i) => {
      if (s.status === 'fulfilled') results.push({ ...entries[i], ...s.value });
      else errors.push({ index: i, activity: entries[i].subCategory || entries[i].activitySlug, error: s.reason.message });
    });
    const totals = results.reduce((acc, e) => {
      const scope = e.scope || 'scope1';
      acc[scope] = (acc[scope] || 0) + e.co2eKg;
      acc.total += e.co2eKg;
      return acc;
    }, { scope1: 0, scope2: 0, scope3: 0, total: 0 });
    return { ...totals, entries: results, errors };
  }
  estimateBaseline(answers = {}) {
    const country = F.normaliseCountry(answers.country);
    const oneOf = (v, list, def) => (list.includes(v) ? v : def);
    const legacyKm = toNum(answers.avgFlightHours) * F.QUIZ.flightKmPerHour; 

    const a = {
      householdSize: Math.round(clampNum(answers.householdSize, 2, 1, 20)),
      homeSqm: clampNum(answers.homeSqm, 80, 10, 1000),
      heatingType: oneOf(answers.heatingType, ['gas', 'electric', 'heat_pump', 'none'], 'none'),
      electricityKwhPerMonth: clampNum(answers.electricityKwhPerMonth, 200, 0, 5000),
      carType: oneOf(answers.carType, ['petrol', 'diesel', 'hybrid', 'electric', 'none'], 'petrol'),
      kmPerWeek: clampNum(answers.kmPerWeek, 100, 0, 5000),
      flightsPerYear: clampNum(answers.flightsPerYear, 1, 0, 100),
      avgFlightKm: clampNum(answers.avgFlightKm ?? (Number.isFinite(legacyKm) ? legacyKm : undefined), 1200, 0, 20000),
      meatDaysPerWeek: Math.round(clampNum(answers.meatDaysPerWeek, 4, 0, 7)),
      shoppingBudgetMonthly: clampNum(answers.shoppingBudgetMonthly, 5000, 0, 10000000),
      currency: answers.currency === 'USD' ? 'USD' : 'INR',
    };
    const Q = F.QUIZ;
    const grid = F.gridFactor(country);

    // Housing
    const electricityKg = a.electricityKwhPerMonth * 12 * grid;
    const heatKwh = a.homeSqm * Q.heatingKwhPerSqmYear;
    const heatingKg = a.heatingType === 'gas' ? heatKwh * F.naturalGasKwh
      : a.heatingType === 'electric' ? heatKwh * grid
      : a.heatingType === 'heat_pump' ? (heatKwh / Q.heatPumpCop) * grid
      : 0;

    // Transport
    const carFactor = a.carType === 'electric' ? F.evFactor(country) : F.car[a.carType];
    const carKg = a.carType === 'none' ? 0 : a.kmPerWeek * 52 * carFactor;
    const flightKg = a.flightsPerYear * 2 * a.avgFlightKm * F.flight.domestic; 

    // Food: a meat day
    const meatDay = Q.meatMealFactor + (Q.mealsPerDay - 1) * Q.vegMealFactor;
    const vegDay = Q.mealsPerDay * Q.vegMealFactor;
    const foodKg = 52 * (a.meatDaysPerWeek * meatDay + (7 - a.meatDaysPerWeek) * vegDay);

    // Shopping
    const budgetUsd = a.currency === 'INR' ? a.shoppingBudgetMonthly / F.INR_PER_USD : a.shoppingBudgetMonthly;
    const shoppingKg = budgetUsd * 12 * Q.shoppingUsdFactor;

    const breakdown = {
      housing: Math.round((electricityKg + heatingKg) / a.householdSize),
      transport: Math.round(carKg + flightKg),
      food: Math.round(foodKg),
      shopping: Math.round(shoppingKg),
    };
    const totalKgPerYear = Object.values(breakdown).reduce((s, v) => s + v, 0);

    return {
      totalKgPerYear,
      breakdown,
      assumptions: {
        country, gridFactor: grid, gridSource: F.gridSource(country), transportSource: F.DEFRA,
        inrPerUsd: F.INR_PER_USD, evKwhPerKm: F.EV_KWH_PER_KM, inputsUsed: a,
        notes: [
          'Flights use the DEFRA 2023 domestic factor for all distances.',
          'Food: a meat day = 1 chicken/fish meal; other meals vegetarian (dal/rice/sabzi factor).',
          'Housing is divided by household size; transport is per person.',
        ],
      },
    };
  }
  async fetchClimatiqFactor(activityId, country, unit) {
    const params = CLIMATIQ_PARAMS[String(unit || '').toLowerCase()];
    if (!process.env.CLIMATIQ_API_KEY || !process.env.CLIMATIQ_DATA_VERSION || !params) return null;
    const res = await axios.post(
      'https://api.climatiq.io/data/v1/estimate',
      {
        emission_factor: {
          activity_id: activityId,
          data_version: process.env.CLIMATIQ_DATA_VERSION,
          region: CLIMATIQ_REGION[country] || undefined,
        },
        parameters: params,
      },
      { headers: { Authorization: `Bearer ${process.env.CLIMATIQ_API_KEY}` }, timeout: 5000 }
    );
    return { factor: toNum(res.data?.co2e) };
  }
  getLocalFactor(slug, country) {
    const map = {
      electricity_kwh: F.gridFactor(country),
      natural_gas_kwh: F.naturalGasKwh,
      lpg_litre: 1.51,             
      petrol_litre: 2.31,      
      diesel_litre: 2.66155,          
      petrol_car_km: F.car.petrol,
      diesel_car_km: F.car.diesel,
      electric_car_km: F.evFactor(country),
      flight_km_economy: F.flight.economy,
      flight_km_business: 0.714,    
      beef_kg: 27.0,           
      chicken_kg: 6.9,
      vegetables_kg: 2.0,
      dairy_litre: 3.2,
    };
    return Object.prototype.hasOwnProperty.call(map, slug) ? map[slug] : null;
  }
}

module.exports = new EmissionCalculatorService();
