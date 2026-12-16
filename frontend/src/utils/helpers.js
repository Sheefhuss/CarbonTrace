export const formatCO2 = (kg) => {
  if (kg == null) return '0 kg';
  if (kg >= 1000) return `${(kg / 1000).toFixed(2)} t CO₂e`;
  return `${Math.round(kg)} kg CO₂e`;
};

export const fmtDate = (dateString) => {
  if (!dateString) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateString));
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(dateString);
  return d.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
};

export const DEFAULT_BENCHMARKS = { targetKgPerMonth: 208, countryKgPerMonth: 242, worldKgPerMonth: 550 };

export const footprintContext = (totalKgPerYear, bench = DEFAULT_BENCHMARKS) => {
  if (totalKgPerYear <= bench.targetKgPerMonth * 12) return { label: 'At or below the 2030 target', color: '#40926d' };
  if (totalKgPerYear <= bench.countryKgPerMonth * 12) return { label: 'Below the national average', color: '#64b18c' };
  if (totalKgPerYear <= bench.worldKgPerMonth * 12) return { label: 'Above the national average', color: '#ca8a04' };
  return { label: 'Above the world average', color: '#ef4444' };
};

export const co2Equivalents = (kg, activities = null) => {
  if (!kg || kg <= 0) return [];
  const f = (value, fallback) => activities?.find((a) => a.value === value)?.factor ?? fallback;
  const petrol = f('Personal Car (Gasoline)', 0.1645);
  const meal = f('Vegetarian (Standard Dal / Rice / Sabzi)', 1.2);
  const flight = f('Flight (Domestic)', 0.24587);
  const grid = f('Electricity (Grid)', 0.675);
  const all = [
    { icon: '🚗', n: kg / petrol, text: (n) => `${n} km driven in a petrol car` },
    { icon: '🥗', n: kg / meal, text: (n) => `${n} vegetarian meals equivalent` },
    { icon: '🌳', n: kg / 21, text: (n) => `${n} trees needed 1 year to absorb this` },
    { icon: '✈️', n: kg / flight, text: (n) => `${n} km of domestic flight` },
    { icon: '💡', n: kg / grid, text: (n) => `${n} kWh of Indian grid electricity` },
  ];
  return all
    .map((e) => ({ icon: e.icon, n: Math.round(e.n), text: e.text }))
    .filter((e) => e.n >= 1 && e.n < 99999)
    .slice(0, 3)
    .map((e) => ({ icon: e.icon, text: e.text(e.n) }));
};

export const COUNTRY_AVERAGES = {
  IND:   { name: 'India',         kgPerMonth: DEFAULT_BENCHMARKS.countryKgPerMonth },
  WORLD: { name: 'World Average', kgPerMonth: DEFAULT_BENCHMARKS.worldKgPerMonth },
};

export const detectUserLocation = () =>
  new Promise((resolve) => {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`
          );
          const data = await res.json();
          const state = data.address?.state || data.address?.region || null;
          const city = data.address?.city || data.address?.town || data.address?.village || null;
          const country = data.address?.country_code?.toUpperCase() || null;
          resolve({ state, city, country, latitude, longitude });
        } catch {
          resolve(null);
        }
      },
      () => resolve(null),
      { timeout: 5000 }
    );
  });

export const DAILY_FACTS = [
  { fact: 'A vegetarian meal produces about 1.2 kg CO₂e — about the same as driving 7 km in a petrol car.', emoji: '🍛' },
  { fact: 'If everyone ate plant-based, global food emissions would drop by 70%.', emoji: '🥗' },
  { fact: 'Aviation is 3–4× more warming than its CO₂ alone, because of contrails.', emoji: '✈️' },
  { fact: 'One tree absorbs ~21 kg CO₂/year. It would take about 140 trees to absorb the 2.9 t CO₂e an average Indian emits in a year.', emoji: '🌳' },
  { fact: 'India\'s electricity grid emits about 0.675 kg CO₂ per kWh (CEA, FY2025-26) — well above the cleanest grids in the world.', emoji: '⚡' },
  { fact: 'EVs in India still emit roughly 0.10 kg CO₂ per km because of the coal-heavy grid — about 40% less than a petrol car, and falling as the grid gets cleaner.', emoji: '🔋' },
  { fact: 'The fashion industry produces 10% of all global CO₂ — more than aviation and shipping combined.', emoji: '👕' },
  { fact: 'Food waste causes 8% of global greenhouse gases. Buying only what you need matters.', emoji: '🗑️' },
  { fact: 'Going vegetarian saves ~0.5 tonnes CO₂ per person per year on average.', emoji: '🥦' },
  { fact: 'Working from home one extra day/week saves ~200 kg CO₂/year from commuting.', emoji: '🏠' },
  { fact: 'Charging your phone daily for a year produces about 1 kg CO₂ — tiny compared to diet.', emoji: '📱' },
  { fact: 'Rice paddies produce methane — 1 kg of rice emits ~4.45 kg CO₂e from flooded fields.', emoji: '🍚' },
  { fact: 'LED bulbs use 75% less energy than old bulbs, saving 60+ kg CO₂/year per home.', emoji: '💡' },
  { fact: 'The average Indian emits about 2.9 tonnes CO₂e per year — below the world average, but rising.', emoji: '🇮🇳' },
  { fact: 'Methane is 80× more potent than CO₂ over 20 years. Livestock is the biggest methane source.', emoji: '🐄' },
  { fact: 'Solar panels in India generate electricity at ~0.05 kg CO₂/kWh — 16× cleaner than coal.', emoji: '☀️' },
  { fact: 'Taking the train instead of flying for 500 km cuts emissions by ~85%.', emoji: '🚆' },
  { fact: 'A smartphone\'s biggest carbon cost is manufacturing — 80% of its lifetime emissions.', emoji: '📲' },
  { fact: 'Keeping your home 1°C cooler reduces heating emissions by ~8%.', emoji: '🌡️' },
  { fact: 'Buying second-hand clothing saves ~3 kg CO₂ per item compared to buying new.', emoji: '🛍️' },
  { fact: 'Global deforestation causes ~15% of all greenhouse gas emissions annually.', emoji: '🪵' },
  { fact: 'Swapping mutton for chicken cuts a meal\'s footprint by about 80% (7.2 vs 1.5 kg CO₂e in CarbonTrace).', emoji: '🍗' },
  { fact: 'India aims to reach net-zero by 2070 — 20 years after the EU.', emoji: '🎯' },
  { fact: 'Composting food waste instead of landfilling reduces its emissions by 95%.', emoji: '♻️' },
  { fact: 'The average car spends 95% of its life parked. E-bikes have a footprint 10× lower per km.', emoji: '🛵' },
  { fact: 'Carbon credits fund projects like reforestation or renewables to offset emissions elsewhere.', emoji: '💳' },
  { fact: 'The top 10% of global emitters cause 50% of all emissions.', emoji: '📊' },
  { fact: 'Ocean shipping is the most efficient way to move goods, producing just 2.5% of global CO₂.', emoji: '🚢' },
  { fact: 'Concrete production causes ~8% of global CO₂ emissions.', emoji: '🏗️' },
  { fact: 'Reducing meat consumption saves ~400 kg CO₂ per person per year.', emoji: '🥗' },
];

export const getDailyFact = () => {
  const day = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
  return DAILY_FACTS[day % DAILY_FACTS.length];
};

const pad = (n) => String(n).padStart(2, '0');
export const localDateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const getWeekStart = (now = new Date()) => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return localDateKey(d);
};

export const getCurrentWeekKey = (now = new Date()) => {
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return `${d.getUTCFullYear()}-W${pad(Math.ceil(((d - yearStart) / 86400000 + 1) / 7))}`;
};

export const PLANT_BASED = [
  'Vegan (Strictly Plant-Based)',
  'Vegetarian (Standard Dal / Rice / Sabzi)',
  'Vegetarian (Dairy-Heavy / Paneer / Ghee)',
];
export const VEGAN = ['Vegan (Strictly Plant-Based)'];
export const ECO_TRIPS = ['Bus / Public Transit', 'Train / Metro', 'Bicycle / Walk'];
export const ZERO_EMISSION_TRIPS = ['Bicycle / Walk'];

const inGroup = (e, group, since) => group.includes(e.subCategory) && (!since || e.date >= since);
const sumQty = (emissions, group, since) =>
  emissions.filter((e) => inGroup(e, group, since)).reduce((t, e) => t + (parseFloat(e.quantity) || 0), 0);
const countEntries = (emissions, group, since) => emissions.filter((e) => inGroup(e, group, since)).length;

const isMonthEnding = (d = new Date()) => d.getDate() > new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - 7;

export const BADGES = [
  { id: 'first_log',    icon: '🌱', name: 'First Step',    desc: 'Logged your first activity',            condition: (s) => s.totalLogs >= 1 },
  { id: 'week_streak',  icon: '🔥', name: '7-Day Streak',  desc: 'Used the app 7 days in a row',          condition: (s) => s.streakDays >= 7 },
  { id: 'month_streak', icon: '⚡', name: '30-Day Streak', desc: 'Used the app 30 days in a row',         condition: (s) => s.streakDays >= 30 },
  { id: 'ten_logs',     icon: '📊', name: 'Data Tracker',  desc: 'Logged 10 activities',                  condition: (s) => s.totalLogs >= 10 },
  { id: 'fifty_logs',   icon: '🏆', name: 'Committed',     desc: 'Logged 50 activities',                  condition: (s) => s.totalLogs >= 50 },
  { id: 'below_avg',    icon: '🌍', name: 'Below Average', desc: 'Monthly footprint below world average', condition: (s) => isMonthEnding() && s.monthlyKg > 0 && s.monthlyKg < s.worldAvgMonthly },
  { id: 'offset_1t',    icon: '🌲', name: 'Tree Planter',  desc: 'Offset 1 tonne of CO₂',                condition: (s) => s.totalOffsetKg >= 1000 },
  { id: 'quiz_done',    icon: '📝', name: 'Self-Aware',    desc: 'Completed the footprint quiz',          condition: (s) => s.hasBaseline },
  { id: 'veg_week',     icon: '🥗', name: 'Green Plate',   desc: '7 plant-based meals logged',            condition: (s) => s.vegMeals >= 7 },
  { id: 'no_car',       icon: '🚶', name: 'Car-Free',      desc: 'Logged 5 zero-emission trips',          condition: (s) => s.zeroCarbonTrips >= 5 },
  { id: 'century',      icon: '💯', name: 'Century Club',  desc: 'Earned 100 points',                     condition: (s) => s.points >= 100 },
  { id: 'friend_made',  icon: '🤝', name: 'Connected',     desc: 'Added your first friend',               condition: (s) => s.friends >= 1 },
];

export const computeBadges = (user, emissions, benchmarks = DEFAULT_BENCHMARKS) => {
  const monthStart = `${localDateKey().slice(0, 7)}-01`;
  const monthlyKg = emissions
    .filter((e) => e.date >= monthStart)
    .reduce((sum, e) => sum + parseFloat(e.co2eKg || 0), 0);

  const stats = {
    totalLogs: emissions.length,
    streakDays: user?.streakDays || 0,
    monthlyKg,
    worldAvgMonthly: benchmarks.worldKgPerMonth,
    totalOffsetKg: user?.totalOffsetKg || 0,
    hasBaseline: !!user?.baselineFootprint,
    vegMeals: sumQty(emissions, PLANT_BASED),
    zeroCarbonTrips: countEntries(emissions, ZERO_EMISSION_TRIPS),
    points: user?.points || 0,
    friends: (user?.friends || []).length,
  };
  return BADGES.map((b) => ({ ...b, earned: b.condition(stats) || !!user?.earnedBadges?.includes(b.id) }));
};

const ALL_CHALLENGES = [
  { id: 'no_meat_week', icon: '🥗', name: 'No-Meat Week', desc: 'Log 7 plant-based meals this week',
    target: 7, unit: 'meals', points: 60, type: 'weekly',
    check: (em) => Math.floor(sumQty(em, PLANT_BASED, getWeekStart())) },
  { id: 'green_commute', icon: '🚌', name: 'Green Commute', desc: '5 eco-friendly trips this week (bus, train/metro, walk, cycle)',
    target: 5, unit: 'trips', points: 50, type: 'weekly',
    check: (em) => countEntries(em, ECO_TRIPS, getWeekStart()) },
  { id: 'five_day_logger', icon: '🔥', name: '5-Day Logger', desc: 'Keep a 5-day streak',
    target: 5, unit: 'days', points: 40, type: 'streak',
    check: (_, user) => Math.min(user?.streakDays || 0, 5) },
  { id: 'light_footprint', icon: '🌍', name: 'Light Footprint', desc: 'Keep this month under 300 kg CO₂e with 5+ logs (checked in the last 7 days)',
    target: 1, unit: 'month', points: 80, type: 'monthly',
    check: (em) => {
      const monthStart = `${localDateKey().slice(0, 7)}-01`;
      const month = em.filter((e) => e.date >= monthStart);
      const kg = month.reduce((t, e) => t + (parseFloat(e.co2eKg) || 0), 0);
      return isMonthEnding() && month.length >= 5 && kg < 300 ? 1 : 0;
    } },
  { id: 'cycle_hero', icon: '🚴', name: 'Cycle Hero', desc: '3 cycling or walking trips this week',
    target: 3, unit: 'trips', points: 45, type: 'weekly',
    check: (em) => countEntries(em, ZERO_EMISSION_TRIPS, getWeekStart()) },
  { id: 'plant_power', icon: '🥦', name: 'Plant Power', desc: '3 fully vegan meals this week',
    target: 3, unit: 'meals', points: 35, type: 'weekly',
    check: (em) => Math.floor(sumQty(em, VEGAN, getWeekStart())) },
];

export const FEATURED_CHALLENGES_PER_WEEK = 3;

const seededShuffle = (array, seed) => {
  const result = [...array];
  let random = seed.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  for (let i = result.length - 1; i > 0; i--) {
    random = (random * 9301 + 49297) % 233280;
    const j = Math.floor((random / 233280) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

export const CHALLENGES = seededShuffle(ALL_CHALLENGES, getCurrentWeekKey()).slice(0, FEATURED_CHALLENGES_PER_WEEK);