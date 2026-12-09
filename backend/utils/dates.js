'use strict';

const TZ = process.env.APP_TIMEZONE || 'Asia/Kolkata';

const todayYmd = (d = new Date(), tz = TZ) => d.toLocaleDateString('en-CA', { timeZone: tz });

const addDays = (ymd, n) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

const monthStart = (ymd) => `${ymd.slice(0, 7)}-01`;

const monthRange = (monthsAgo = 0, today = todayYmd()) => {
  const [y, m] = today.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 - monthsAgo, 1));
  const last = new Date(Date.UTC(y, m - monthsAgo, 0));
  return {
    label: first.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
    start: first.toISOString().slice(0, 10),
    end: last.toISOString().slice(0, 10),
  };
};

const weekStart = (ymd = todayYmd()) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // Mon=0 ... Sun=6
  return addDays(ymd, -dow);
};

const daysInMonth = (ymd) => {
  const [y, m] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

module.exports = { TZ, todayYmd, addDays, monthStart, monthRange, weekStart, daysInMonth };
