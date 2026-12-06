'use strict';
const round = (n, dp = 6) => { const m = 10 ** dp; return Math.round(n * m) / m; };

const DEFRA = 'DEFRA 2023';
const CEA = 'CEA CO2 Baseline Database v22.0 (FY2025-26)';
const POORE = 'Poore & Nemecek (2018)';

const parsedRate = Number(process.env.INR_PER_USD);
const INR_PER_USD = parsedRate > 0 ? parsedRate : 92.5; 

// electricity
const GRID = {
  IND: 0.675,   
  GBR: 0.20705, 
  USA: 0.386,   
  FRA: 0.052,   
  NOR: 0.010,  
  WORLD: 0.475, 
};
const COUNTRY_ALIASES = {
  IN: 'IND', INDIA: 'IND', US: 'USA', 'UNITED STATES': 'USA',
  UK: 'GBR', GB: 'GBR', 'UNITED KINGDOM': 'GBR', FR: 'FRA', FRANCE: 'FRA', NO: 'NOR', NORWAY: 'NOR',
};

function normaliseCountry(c) {
  const k = String(c || '').trim().toUpperCase();
  if (Object.prototype.hasOwnProperty.call(GRID, k)) return k;
  return COUNTRY_ALIASES[k] || 'WORLD';
}
const gridFactor = (c) => GRID[normaliseCountry(c)];
function gridSource(c) {
  const k = normaliseCountry(c);
  if (k === 'IND') return CEA;
  if (k === 'GBR') return `${DEFRA} UK electricity`;
  return 'Carried over from README (Brander et al. 2011 / Ecometrica); not re-verified';
}

const ELECTRICITY = new Proxy(GRID, {
  get: (t, k) => (typeof k === 'string' && !(k in t) ? t[normaliseCountry(k)] : t[k]),
});

// ------------------------------------------------------------------ transport
const EV_KWH_PER_KM = 0.15;
const evFactor = (c) => round(gridFactor(c) * EV_KWH_PER_KM, 4);

const CAR = {
  petrol: 0.1645,  
  diesel: 0.16984,  
  hybrid: 0.11898,  
  electric: evFactor('IND'),
};
const FLIGHT = {
  domestic: 0.24587,
  economy: 0.24587,
};
const BUS_PKM = 0.10846;  
const RAIL_PKM = 0.03546; 
const NATURAL_GAS_KWH = 0.18293; 

// food
const FOOD = { MUTTON: 7.2, WHITE_MEAT: 1.5, PANEER: 2.0, DAL: 1.2, STREET: 1.0, VEGAN: 0.8 };

// shopping
const SHOP_USD = { CLOTHING: 0.5, ELECTRONICS: 1.2, FURNITURE: 0.8 }; 
const perInr = (usd) => round(usd / INR_PER_USD, 6);

//  catalog
const CATALOG = [
  { value: 'Personal Car (Gasoline)', slug: 'petrol_car_km', category: 'transport', label: 'Petrol Car', emoji: '🚗', unit: 'km', factor: CAR.petrol, hint: 'km driven', source: `${DEFRA} average petrol car`, maxQuantity: 5000 },
  { value: 'Personal Car (EV)', slug: 'electric_car_km', category: 'transport', label: 'Electric Car', emoji: '⚡', unit: 'km', factor: (c) => evFactor(c), gridDependent: true, hint: 'km driven', source: `${gridSource('IND')} x ${EV_KWH_PER_KM} kWh/km (assumption)`, maxQuantity: 5000 },
  { value: 'Bus / Public Transit', slug: 'bus_km', category: 'transport', label: 'Local Bus', emoji: '🚌', unit: 'km', factor: BUS_PKM, hint: 'km travelled', source: `${DEFRA} average local bus, per passenger-km`, maxQuantity: 2000 },
  { value: 'Train / Metro', slug: 'rail_km', category: 'transport', label: 'Train / Metro', emoji: '🚆', unit: 'km', factor: RAIL_PKM, hint: 'km travelled', source: `${DEFRA} national rail, per passenger-km`, maxQuantity: 5000 },
  { value: 'Flight (Domestic)', slug: 'flight_km_economy', category: 'transport', label: 'Domestic Flight', emoji: '✈️', unit: 'km', factor: FLIGHT.domestic, hint: 'one-way distance', source: `${DEFRA} domestic flight, average passenger, excl. radiative forcing`, maxQuantity: 5000 },
  { value: 'Bicycle / Walk', slug: 'bicycle_walk_km', category: 'transport', label: 'Bicycle / Walking', emoji: '🚲', unit: 'km', factor: 0, hint: 'zero emissions!', source: 'Zero direct emissions', maxQuantity: 500 },

  { value: 'Electricity (Grid)', slug: 'electricity_kwh', category: 'housing', label: 'Grid Electricity', emoji: '💡', unit: 'kWh', factor: (c) => gridFactor(c), gridDependent: true, hint: 'kWh used (see your bill)', source: CEA, maxQuantity: 10000 },

  { value: 'Heavy Meat (Mutton)', slug: 'mutton_serving', category: 'food', label: 'Red Meat (Mutton)', emoji: '🍖', unit: 'servings', factor: FOOD.MUTTON, hint: 'number of meals', source: `${POORE}, per meal`, maxQuantity: 50 },
  { value: 'White Meat (Chicken / Fish / Seafood)', slug: 'white_meat_serving', category: 'food', label: 'Chicken / Fish', emoji: '🍗', unit: 'servings', factor: FOOD.WHITE_MEAT, hint: 'number of meals', source: `${POORE}, per meal`, maxQuantity: 50 },
  { value: 'Vegetarian (Dairy-Heavy / Paneer / Ghee)', slug: 'veg_dairy_serving', category: 'food', label: 'Veg with Dairy (Paneer)', emoji: '🧀', unit: 'servings', factor: FOOD.PANEER, hint: 'number of meals', source: `${POORE}, per meal`, maxQuantity: 50 },
  { value: 'Vegetarian (Standard Dal / Rice / Sabzi)', slug: 'veg_standard_serving', category: 'food', label: 'Dal / Rice / Sabzi', emoji: '🍛', unit: 'servings', factor: FOOD.DAL, hint: 'number of meals', source: `${POORE}, per meal`, maxQuantity: 50 },
  { value: 'Fast Food / Street Food (Mixed)', slug: 'street_food_serving', category: 'food', label: 'Street Food / Fast Food', emoji: '🍔', unit: 'servings', factor: FOOD.STREET, hint: 'number of meals', source: `${POORE}, per meal`, maxQuantity: 50 },
  { value: 'Vegan (Strictly Plant-Based)', slug: 'vegan_serving', category: 'food', label: 'Fully Plant-Based', emoji: '🥦', unit: 'servings', factor: FOOD.VEGAN, hint: 'number of meals', source: `${POORE}, per meal`, maxQuantity: 50 },

  { value: 'Clothing / Fast Fashion', slug: 'clothing_inr', category: 'shopping', label: 'Clothing / Fashion', emoji: '👕', unit: 'INR', factor: perInr(SHOP_USD.CLOTHING), usdFactor: SHOP_USD.CLOTHING, hint: 'amount spent (₹)', source: `Spend-based ${SHOP_USD.CLOTHING} kg/USD at INR ${INR_PER_USD}/USD`, maxQuantity: 10000000 },
  { value: 'Electronics', slug: 'electronics_inr', category: 'shopping', label: 'Electronics / Gadgets', emoji: '📱', unit: 'INR', factor: perInr(SHOP_USD.ELECTRONICS), usdFactor: SHOP_USD.ELECTRONICS, hint: 'amount spent (₹)', source: `Spend-based ${SHOP_USD.ELECTRONICS} kg/USD at INR ${INR_PER_USD}/USD`, maxQuantity: 10000000 },
  { value: 'Furniture', slug: 'furniture_inr', category: 'shopping', label: 'Furniture / Home Goods', emoji: '🛋️', unit: 'INR', factor: perInr(SHOP_USD.FURNITURE), usdFactor: SHOP_USD.FURNITURE, hint: 'amount spent (₹)', source: `Spend-based ${SHOP_USD.FURNITURE} kg/USD at INR ${INR_PER_USD}/USD`, maxQuantity: 10000000 },
];

const findActivity = (key) => {
  if (!key) return null;
  const k = String(key).trim();
  return CATALOG.find((a) => a.value === k || a.slug === k) || null;
};
const factorOf = (item, country) => (typeof item.factor === 'function' ? item.factor(country) : item.factor);

const catalogFor = (country) => CATALOG.map((a) => ({
  value: a.value, category: a.category, label: a.label, emoji: a.emoji, unit: a.unit,
  factor: round(factorOf(a, country), 6), hint: a.hint, source: a.source,
  maxQuantity: a.maxQuantity, gridDependent: !!a.gridDependent,
}));

const meta = (country) => {
  const cc = normaliseCountry(country);
  return { defra: DEFRA, country: cc, gridFactor: gridFactor(cc), gridSource: gridSource(cc), inrPerUsd: INR_PER_USD, evKwhPerKm: EV_KWH_PER_KM };
};

// quiz model
const QUIZ = {
  heatingKwhPerSqmYear: 80,
  heatPumpCop: 3,
  flightKmPerHour: 750,         
  mealsPerDay: 2,                
  meatMealFactor: FOOD.WHITE_MEAT, 
  vegMealFactor: FOOD.DAL,        
  shoppingUsdFactor: SHOP_USD.CLOTHING, 
};

// benchmarks
const BENCHMARKS = {
  label: '1.5 °C-aligned 2030 per-capita target',
  targetYearKg: 2500,
  perCapitaYearKg: { IND: 2900, WORLD: 6600 },
};
const benchmarksFor = (country) => {
  const cc = normaliseCountry(country);
  const yearly = BENCHMARKS.perCapitaYearKg[cc] ?? BENCHMARKS.perCapitaYearKg.WORLD;
  return {
    basis: 'kg CO2e per person per month', targetLabel: BENCHMARKS.label, country: cc,
    targetKgPerMonth: Math.round(BENCHMARKS.targetYearKg / 12),
    countryKgPerMonth: Math.round(yearly / 12),
    worldKgPerMonth: Math.round(BENCHMARKS.perCapitaYearKg.WORLD / 12),
  };
};

module.exports = {
  DEFRA, CEA, INR_PER_USD, EV_KWH_PER_KM,
  electricity: ELECTRICITY, car: CAR, flight: FLIGHT,
  bus: BUS_PKM, rail: RAIL_PKM, naturalGasKwh: NATURAL_GAS_KWH,
  normaliseCountry, gridFactor, gridSource, evFactor,
  CATALOG, findActivity, factorOf, catalogFor, meta,
  QUIZ, BENCHMARKS, benchmarksFor,
};
