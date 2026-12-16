const express = require('express');
const { body, validationResult } = require('express-validator');
const { Op, fn, col } = require('sequelize');
const { sequelize, User, Message, EmissionEntry } = require('../models');
const D = require('../utils/dates');
const G = require('../utils/gamification');
const F = require('../utils/emissionFactors');
const { adjustPoints } = require('../utils/points');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/friends', async (req, res, next) => {
  try {
    const me = await User.findByPk(req.user.id);
    const friends = await User.findAll({
      where: { id: { [Op.in]: me.friends || [] } },
      attributes: ['id', 'name', 'username', 'avatarIndex', 'points', 'streakDays', 'friendCode']
    });
    res.json(friends);
  } catch (err) { next(err); }
});

router.post('/connect-friend', [
  body('friendCode').trim().notEmpty().toUpperCase(),
], async (req, res, next) => {
  try {
    const { friendCode } = req.body;
    const me = await User.findByPk(req.user.id);
    const friend = await User.findOne({ where: { friendCode: friendCode.toUpperCase() } });

    if (!friend) return res.status(404).json({ error: 'User not found' });
    if (friend.id === me.id) return res.status(400).json({ error: 'Cannot add yourself' });

    const myFriends = me.friends || [];
    if (myFriends.includes(friend.id)) return res.status(400).json({ error: 'Already friends' });

    await me.update({ friends: [...myFriends, friend.id] });
    const theirFriends = friend.friends || [];
    if (!theirFriends.includes(me.id)) await friend.update({ friends: [...theirFriends, me.id] });

    res.json({ message: `Connected with ${friend.name}` });
  } catch (err) { next(err); }
});

router.get('/messages/unread-counts', async (req, res, next) => {
  try {
    const unread = await Message.findAll({
      where: { receiverId: req.user.id, readAt: null },
      attributes: ['senderId', [fn('COUNT', col('id')), 'count']],
      group: ['senderId']
    });
    const counts = {};
    unread.forEach(r => { counts[r.senderId] = parseInt(r.get('count'), 10); });
    res.json(counts);
  } catch (err) { next(err); }
});

router.get('/messages/:friendId', async (req, res, next) => {
  try {
    await Message.update(
      { readAt: new Date() },
      { where: { senderId: req.params.friendId, receiverId: req.user.id, readAt: null } }
    );
    const messages = await Message.findAll({
      where: {
        [Op.or]: [
          { senderId: req.user.id, receiverId: req.params.friendId },
          { senderId: req.params.friendId, receiverId: req.user.id }
        ]
      },
      order: [['createdAt', 'ASC']]
    });
    res.json(messages);
  } catch (err) { next(err); }
});

router.post('/messages/:friendId', async (req, res, next) => {
  try {
    const text = String(req.body.text || '').trim();
    if (!text || text.length > 1000) return res.status(400).json({ error: 'Message must be 1 to 1000 characters' });
    if (!(req.user.friends || []).includes(req.params.friendId)) {
      return res.status(403).json({ error: 'You can only message friends' });
    }
    const message = await Message.create({ senderId: req.user.id, receiverId: req.params.friendId, text });
    res.status(201).json(message);
  } catch (err) { next(err); }
});

router.delete('/messages/:messageId', async (req, res, next) => {
  try {
    const message = await Message.findByPk(req.params.messageId);
    if (message && message.senderId === req.user.id) {
      await message.destroy();
      return res.json({ success: true });
    }
    res.status(403).json({ error: 'Unauthorized' });
  } catch (err) { next(err); }
});

const PLANT = ['Vegan (Strictly Plant-Based)', 'Vegetarian (Standard Dal / Rice / Sabzi)', 'Vegetarian (Dairy-Heavy / Paneer / Ghee)'];
const VEGAN = ['Vegan (Strictly Plant-Based)'];
const ECO = ['Bus / Public Transit', 'Train / Metro', 'Bicycle / Walk'];
const ZERO = ['Bicycle / Walk'];

const inGroup = (entries, group) => entries.filter((e) => group.includes(e.subCategory));
const meals = (entries, group) => Math.floor(inGroup(entries, group).reduce((t, e) => t + (Number(e.quantity) || 0), 0));

const CHALLENGES = [
  { id: 'no_meat_week', name: 'No-Meat Week', done: ({ week }) => meals(week, PLANT) >= 7 },
  { id: 'green_commute', name: 'Green Commute', done: ({ week }) => inGroup(week, ECO).length >= 5 },
  { id: 'five_day_logger', name: '5-Day Logger', done: ({ user }) => (user.streakDays || 0) >= 5 },
  { id: 'light_footprint', name: 'Light Footprint', monthly: true,
    done: ({ month, monthEnding }) => monthEnding && month.length >= 5 && month.reduce((t, e) => t + (Number(e.co2eKg) || 0), 0) < 300 },
  { id: 'cycle_hero', name: 'Cycle Hero', done: ({ week }) => inGroup(week, ZERO).length >= 3 },
  { id: 'plant_power', name: 'Plant Power', done: ({ week }) => meals(week, VEGAN) >= 3 },
];

const BADGES = {
  first_log: (s) => s.all.length >= 1,
  week_streak: (s) => s.user.streakDays >= 7,
  month_streak: (s) => s.user.streakDays >= 30,
  ten_logs: (s) => s.all.length >= 10,
  fifty_logs: (s) => s.all.length >= 50,
  below_avg: (s) => s.monthEnding && s.monthKg > 0 && s.monthKg < F.benchmarksFor(s.user.country).worldKgPerMonth,
  offset_1t: (s) => s.user.totalOffsetKg >= 1000,
  quiz_done: (s) => !!s.user.baselineFootprint,
  veg_week: (s) => meals(s.all, PLANT) >= 7,
  no_car: (s) => inGroup(s.all, ZERO).length >= 5,
  century: (s) => s.points >= 100,
  friend_made: (s) => (s.user.friends || []).length >= 1,
};

const isoWeekKey = (ymd) => {
  const [y, m, day] = ymd.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, day));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return `${d.getUTCFullYear()}-W${String(Math.ceil(((d - yearStart) / 86400000 + 1) / 7)).padStart(2, '0')}`;
};

const featured = (weekKey) => {
  const list = [...CHALLENGES];
  let random = weekKey.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  for (let i = list.length - 1; i > 0; i--) {
    random = (random * 9301 + 49297) % 233280;
    const j = Math.floor((random / 233280) * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list.slice(0, 3);
};

router.post('/challenges/claim', async (req, res, next) => {
  try {
    const today = D.todayYmd();
    const weekStart = D.weekStart(today);
    const monthStart = D.monthStart(today);
    const weekKey = isoWeekKey(today);

    const result = await sequelize.transaction(async (t) => {
      // Row lock stops double claims
      const me = await User.unscoped().findByPk(req.user.id, { transaction: t, lock: t.LOCK.UPDATE });
      const entries = await EmissionEntry.findAll({
        where: { userId: me.id },
        transaction: t,
      });
      const data = {
        user: me,
        week: entries.filter((e) => e.date >= weekStart && e.date <= today),
        month: entries.filter((e) => e.date >= monthStart && e.date <= today),
        monthEnding: Number(today.slice(8)) > D.daysInMonth(today) - 7,
      };

      const already = me.completedChallenges || [];
      const claimed = featured(weekKey)
        .map((c) => ({
          ...c,
          key: `${c.id}_${c.monthly ? today.slice(0, 7) : weekKey}`,
          points: G.CHALLENGES.find((g) => g.name === c.name).points,
        }))
        .filter((c) => !already.includes(c.key) && c.done(data));

      const added = claimed.reduce((s, c) => s + c.points, 0);
      const stats = {
        ...data,
        all: entries,
        monthKg: data.month.reduce((s, e) => s + (Number(e.co2eKg) || 0), 0),
        points: (me.points || 0) + added,
      };
      const earned = me.earnedBadges || [];
      const newBadges = Object.keys(BADGES).filter((id) => !earned.includes(id) && BADGES[id](stats));

      await me.update({
        completedChallenges: [...already, ...claimed.map((c) => c.key)],
        earnedBadges: [...earned, ...newBadges],
      }, { transaction: t });
      await adjustPoints(me, added, { transaction: t });
      return claimed.map(({ name, points }) => ({ name, points }));
    });

    const fresh = await User.unscoped().findByPk(req.user.id);
    res.json({
      claimed: result,
      points: fresh.points,
      weeklyPoints: fresh.weeklyPoints,
      completedChallenges: fresh.completedChallenges || [],
      earnedBadges: fresh.earnedBadges || [],
    });
  } catch (err) { next(err); }
});

module.exports = router;