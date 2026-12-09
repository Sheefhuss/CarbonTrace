'use strict';

module.exports = {
  POINTS_REGISTRATION: 10,
  POINTS_DAILY_LOGIN: 5,
  POINTS_PER_ENTRY: 2,
  POINTS_LOW_CARBON: 5,
  LOW_CARBON_THRESHOLD_KG: 2,
  // Anti-gaming: only the first N entries per entry-date earn points.
  DAILY_SCORING_ENTRY_CAP: 10,
  // Points only for entries dated today or yesterday 
  SCORING_WINDOW_DAYS: 1,
  CHALLENGES: [
    { name: 'No-Meat Week', points: 60, target: '7 plant-based meals' },
    { name: 'Green Commute', points: 50, target: '5 eco trips' },
    { name: '5-Day Logger', points: 40, target: '5-day streak' },
    { name: 'Light Footprint', points: 80, target: 'monthly total under 300 kg' },
    { name: 'Cycle Hero', points: 45, target: '3 cycling/walking trips' },
    { name: 'Plant Power', points: 35, target: '3 fully vegan meals' },
  ],
};
