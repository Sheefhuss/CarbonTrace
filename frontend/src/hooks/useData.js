import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import useAuthStore from '../context/authStore';

import { localDateKey } from '../utils/helpers';

const errorMessage = (err, fallback) =>
  err.response?.data?.error ||
  err.response?.data?.message ||
  err.response?.data?.errors?.[0]?.msg ||
  fallback;

let catalogCache = null;
let catalogOwner = null;

export const useEmissions = () => {
  const [emissions, setEmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const { user } = useAuthStore();

  const fetchEmissions = useCallback(async () => {
    if (user?.role !== 'individual') {
      setLoading(false);
      return;
    }
    try {
      const res = await axios.get('/api/emissions?limit=500');
      setEmissions(res.data?.data || []);
    } catch (err) {
      console.error('Failed to fetch emissions', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.role]);

  const addEmission = async (activityData) => {
    try {
      const res = await axios.post('/api/emissions', activityData);
      return { ok: true, data: res.data };
    } catch (err) {
      return { ok: false, error: errorMessage(err, 'Failed to save activity') };
    }
  };

  const fetchCatalog = async () => {
    if (catalogCache && catalogOwner === user?.id) return catalogCache;
    try {
      const res = await axios.get('/api/emissions/catalog');
      catalogCache = res.data;
      catalogOwner = user?.id;
      return catalogCache;
    } catch (err) {
      console.error('Failed to fetch catalog', err);
      return null;
    }
  };

  const runQuiz = async (answers) => {
    try {
      const payload = Object.fromEntries(
        Object.entries(answers).map(([k, v]) => [k, typeof v === 'string' && v.trim() !== '' && !isNaN(v) ? Number(v) : v])
      );
      const res = await axios.post('/api/emissions/estimate', payload);
      return res.data;
    } catch (err) {
      console.error('Quiz failed', err);
      return null;
    }
  };

  useEffect(() => {
    fetchEmissions();
  }, [fetchEmissions]);

  return { emissions, loading, addEmission, runQuiz, fetchCatalog, refetch: fetchEmissions };
};

const FALLBACK_TIPS = [
  {
    icon: '🚗',
    title: 'Reduce short car trips',
    desc: 'Walk or cycle for trips under 2 km to significantly cut fuel emissions.',
  },
  {
    icon: '🥗',
    title: 'Try meat-free days',
    desc: 'Cutting meat twice a week is one of the highest-impact diet changes you can make.',
  },
  {
    icon: '🛍️',
    title: 'Shop secondhand or repair',
    desc: 'Choosing pre-owned items or repairing goods cuts manufacturing emissions.',
  },
];

const parseTipsJson = (rawText) => {
  if (!rawText || typeof rawText !== 'string') return null;
  const cleaned = rawText
    .replace(/```json|```/gi, '')
    .trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  const candidate = jsonMatch ? jsonMatch[0] : cleaned;
  const parsed = JSON.parse(candidate);

  if (!parsed || !Array.isArray(parsed.tips) || parsed.tips.length === 0) {
    return null;
  }

  return parsed.tips.slice(0, 3).map((item, idx) => ({
    icon: item?.icon || FALLBACK_TIPS[idx]?.icon || '🌿',
    title: String(item?.title || FALLBACK_TIPS[idx]?.title || 'Eco Tip'),
    desc: String(item?.desc || FALLBACK_TIPS[idx]?.desc || ''),
    saving: item?.saving ? String(item.saving) : '',
  }));
};

const inflight = new Map();     
const FAIL_COOLDOWN_MS = 30 * 60 * 1000;

const readCache = (key) => {
  try {
    const raw = JSON.parse(localStorage.getItem(key));
    const tips = Array.isArray(raw) ? raw : raw?.tips;
    return Array.isArray(tips) && tips.length > 0 ? tips : null;
  } catch {
    return null;
  }
};

const recentlyFailed = (key) => {
  try {
    const t = Number(sessionStorage.getItem(`${key}_failed_at`));
    return t && Date.now() - t < FAIL_COOLDOWN_MS;
  } catch {
    return false;
  }
};

const countRequest = () => {
  try {
    const n = Number(sessionStorage.getItem('ai_tips_requests') || 0) + 1;
    sessionStorage.setItem('ai_tips_requests', String(n));
  } catch {}
};

export const clearAiTipsCache = () => {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('ai_tips_')).forEach((k) => localStorage.removeItem(k));
    Object.keys(sessionStorage).filter((k) => k.startsWith('ai_tips')).forEach((k) => sessionStorage.removeItem(k));
  } catch {}
};

export const useAITips = (emissions, user) => {
  const [tips, setTips] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const hasData = Array.isArray(emissions) && emissions.length > 0;
  const today = localDateKey();
  const cacheKey = `ai_tips_${user?.id || 'guest'}_${today}`;

  const aiEnabled = user?.aiCoachingEnabled !== false;

  const generateTips = useCallback(async () => {
    if (!aiEnabled) {
      setTips(FALLBACK_TIPS);
      setError('AI_DISABLED');
      return;
    }
    if (!hasData) return;
    const cached = readCache(cacheKey);
    if (cached) {
      setTips(cached);
      setError(null);
      return;
    }

    if (recentlyFailed(cacheKey)) {
      setTips(FALLBACK_TIPS);
      setError('TIPS_FALLBACK');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      
      if (!inflight.has(cacheKey)) {
        const n = new Date();   
        const startOfMonth = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-01`;

        const totals = {};
        emissions
          .filter((e) => (e?.date || '') >= startOfMonth)
          .forEach((e) => {
            const cat = (e?.category || 'other').toLowerCase();
            totals[cat] = (totals[cat] || 0) + (parseFloat(e?.co2eKg) || 0);
          });

        const summary = {
          totalKg: Math.round(Object.values(totals).reduce((a, b) => a + b, 0)),
          topSources: Object.entries(totals)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 3)
            .map(([category, kg]) => ({ category, kg: Math.round(kg) })),
          streakDays: user?.streakDays || 0,
        };

        countRequest();
        const p = axios
          .post('/api/ai/tips', summary)
          .then((res) => parseTipsJson(JSON.stringify(res.data)))
          .finally(() => inflight.delete(cacheKey));
        inflight.set(cacheKey, p);
      }

      const generated = await inflight.get(cacheKey);
      if (!generated) throw new Error('INVALID_TIPS_JSON');

      try {
        localStorage.setItem(cacheKey, JSON.stringify({ tips: generated, ts: Date.now() }));
      } catch {}
      setTips(generated);
    } catch (err) {
      try {
        sessionStorage.setItem(`${cacheKey}_failed_at`, String(Date.now()));
      } catch {}
      setError(err?.message || 'TIPS_FALLBACK');
      setTips(FALLBACK_TIPS);
    } finally {
      setLoading(false);
    }
  }, [aiEnabled, hasData, cacheKey, user?.streakDays]);

  useEffect(() => {
    generateTips();
  }, [generateTips]);

  return { tips, loading, error, generateTips };
};