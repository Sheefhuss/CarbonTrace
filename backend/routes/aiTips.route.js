'use strict';
const express = require('express');
const logger = require('../utils/logger');
const { aiLimiter } = require('../middleware/rateLimit');

const router = express.Router();

const getKeys = () =>
  [process.env.GROQ_API_KEY, process.env.GROQ_API_KEY_2, process.env.GROQ_API_KEY_3].filter(Boolean);
const MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

const callGroq = async (payload) => {
  const keys = getKeys();
  if (!keys.length) throw new Error('NO_GROQ_KEYS');
  let lastStatus = 502;
  for (const key of keys) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000),
      });
      if (r.ok) return await r.json();
      lastStatus = r.status;
      logger.warn(`Groq request failed (${r.status}): ${(await r.text()).slice(0, 300)}`);
    } catch (err) {
      logger.warn(`Groq request error: ${err.message}`);
      lastStatus = 502;
    }
  }
  const err = new Error(`GROQ_${lastStatus}`);
  err.status = lastStatus;
  throw err;
};

router.post('/tips', aiLimiter, async (req, res) => {
  const { totalKg = 0, topSources = [], streakDays = 0, country = 'India' } = req.body || {};

  const location = country;
  const top = topSources.map((s) => `${s.category}: ${s.kg} kg`).join(', ') || 'none yet';
  const prompt = `User data:
Location: ${location}
This month: ${Math.round(totalKg)} kg CO2e
Top sources: ${top}
Streak: ${streakDays} days

Give 3 short personalised tips. Max 2 sentences each. Simple language. Positive tone.
Reply ONLY with JSON: {"tips":[{"icon":"emoji","title":"...","desc":"..."}]}`;

  try {
    const data = await callGroq({
      model: MODEL,
      messages: [
        { role: 'system', content: 'You are a carbon footprint coach. Reply ONLY with valid JSON.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.7,
      max_tokens: 1500,
      reasoning_effort: 'low',
      response_format: { type: 'json_object' },
    });
    res.json(JSON.parse(data?.choices?.[0]?.message?.content || ''));
  } catch (err) {
    logger.warn(`AI tips failed: ${err.message}`);
    res.status(502).json({ error: err.message?.startsWith('GROQ_') || err.message === 'NO_GROQ_KEYS' ? err.message : 'TIPS_UNAVAILABLE' });
  }
});

router.post('/chat', aiLimiter, async (req, res) => {

  const { system = '', messages = [] } = req.body || {};
  if (!messages.length || !system) return res.status(400).json({ error: 'NO_MESSAGES' });

  try {
    const data = await callGroq({
      model: MODEL,
      messages: [{ role: 'system', content: String(system).slice(0, 6000) }, ...messages],
      max_tokens: 1500,
      reasoning_effort: 'low',
      temperature: 0.6,
    });
    res.json({ reply: data?.choices?.[0]?.message?.content || '' });
  } catch (err) {
    logger.warn(`AI chat failed: ${err.message}`);
    res.status(502).json({ error: err.message?.startsWith('GROQ_') || err.message === 'NO_GROQ_KEYS' ? err.message : 'CHAT_UNAVAILABLE' });
  }
});

module.exports = router;