import React, { useState, useMemo, useEffect } from 'react';
import { X, CheckCircle, Zap, Leaf } from 'lucide-react';
import { useEmissions } from '../hooks/useData';
import { co2Equivalents } from '../utils/helpers';
import clsx from 'clsx';

const TAB_META = {
  transport: { label: 'Transport', icon: '🚗' },
  food: { label: 'Food', icon: '🍽️' },
  shopping: { label: 'Shopping', icon: '🛍️' },
  housing: { label: 'Energy', icon: '⚡' },
};
const TAB_ORDER = ['transport', 'food', 'shopping', 'housing'];

const UNIT_LABEL = {
  km: 'Distance in km',
  servings: 'Number of meals / servings',
  INR: 'Amount spent (₹)',
  kWh: 'Electricity used (kWh)',
};
const UNIT_SYMBOL = { INR: '₹', servings: 'meals' };

const CO2_LEVELS = [
  { max: 0,    label: 'Zero emissions',  color: '#34d399', icon: '🌟' },
  { max: 2,    label: 'Very low impact', color: '#40926d', icon: '🌱' },
  { max: 10,   label: 'Low impact',      color: '#64b18c', icon: '✅' },
  { max: 30,   label: 'Medium impact',   color: '#f59e0b', icon: '⚠️' },
  { max: 9999, label: 'High impact',     color: '#ef4444', icon: '🔴' },
];
const getCO2Level = (kg) => CO2_LEVELS.find(l => kg <= l.max) || CO2_LEVELS[CO2_LEVELS.length - 1];

const formatFactor = (opt) => {
  if (opt.factor === 0) return null;
  if (opt.unit === 'INR') return `${(opt.factor * 1000).toFixed(1)} kg per ₹1,000`;
  return `${+opt.factor.toFixed(4)} kg/${opt.unit === 'servings' ? 'meal' : opt.unit}`;
};

const groupByCategory = (activities) => {
  const grouped = {};
  TAB_ORDER.forEach(cat => {
    const options = activities.filter(a => a.category === cat);
    if (options.length) grouped[cat] = { ...TAB_META[cat], options };
  });
  return grouped;
};

export default function LogActivityModal({ onClose, onSaved }) {
  const [catalog, setCatalog] = useState(null);
  const [catalogError, setCatalogError] = useState(false);
  const [activeTab, setActiveTab] = useState(null);
  const [selected, setSelected] = useState(null);
  const [quantity, setQuantity] = useState('');
  const [loading, setLoading] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [success, setSuccess] = useState(null);

  const { addEmission, fetchCatalog } = useEmissions();

  const loadCatalog = async () => {
    setCatalogError(false);
    const data = await fetchCatalog();
    if (!data?.activities?.length) { setCatalogError(true); return; }
    const grouped = groupByCategory(data.activities);
    const first = Object.keys(grouped)[0];
    setCatalog({ ...data, grouped });
    setActiveTab(first);
    setSelected(grouped[first].options[0]);
  };
  useEffect(() => { loadCatalog(); /* eslint-disable-next-line */ }, []);

  const points = catalog?.meta?.points || { perEntry: 2, lowCarbon: 5, lowCarbonThresholdKg: 2 };
  const tab = catalog?.grouped?.[activeTab];

  const estimatedCo2 = useMemo(() => {
    const q = parseFloat(quantity);
    if (!q || q <= 0 || !selected) return 0;
    return parseFloat((q * selected.factor).toFixed(2));
  }, [quantity, selected]);

  const level = getCO2Level(estimatedCo2);
  const equivalents = useMemo(() => co2Equivalents(estimatedCo2, catalog?.activities), [estimatedCo2, catalog]);
  const qtyNum = parseFloat(quantity);
  const isLowCarbon = qtyNum > 0 && estimatedCo2 <= points.lowCarbonThresholdKg;

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setSelected(catalog.grouped[tabId].options[0]);
    setQuantity('');
    setSaveError('');
  };
  const handleSelect = (opt) => { setSelected(opt); setQuantity(''); setSaveError(''); };

  const handleSubmit = async () => {
    if (!(qtyNum > 0) || !selected) return;
    setLoading(true);
    setSaveError('');
    const result = await addEmission({
      category: activeTab,
      subCategory: selected.value,
      quantity: qtyNum,
      unit: selected.unit,
    });
    setLoading(false);
    if (result.ok) {
      if (onSaved) await onSaved();
      const d = result.data || {};
      setSuccess({
        co2: d.entry?.co2eKg ?? estimatedCo2,           // value the SERVER saved, not the preview
        isLowCarbon: d.bonusReason === 'low_carbon_bonus',
        pointsEarned: d.pointsEarned ?? 0,
        dailyCapReached: !!d.dailyCapReached,
      });
      setTimeout(() => onClose(), 2000);
    } else {
      setSaveError(result.error || 'Failed to save. Please try again.');
    }
  };

  const shell = (children) => (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-md z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-forest-900 border border-white/10 rounded-2xl shadow-2xl p-8 flex flex-col items-center gap-4 text-center">
        {children}
      </div>
    </div>
  );

  if (catalogError) {
    return shell(
      <>
        <p className="text-white font-semibold">Couldn't load activities</p>
        <p className="text-forest-400 text-sm">Check your connection and try again.</p>
        <div className="flex gap-3 w-full">
          <button onClick={onClose} className="btn-secondary flex-1 py-2.5 text-sm">Close</button>
          <button onClick={loadCatalog} className="btn-primary flex-1 py-2.5 text-sm">Retry</button>
        </div>
      </>
    );
  }
  if (!catalog) {
    return shell(<div className="w-8 h-8 border-2 border-white/30 border-t-white rounded-full animate-spin" />);
  }

  if (success) {
    return shell(
      <>
        <div className="w-16 h-16 rounded-full bg-forest-500/20 flex items-center justify-center">
          <CheckCircle size={32} className="text-forest-400" />
        </div>
        <div>
          <p className="text-xl font-bold text-white">Activity saved!</p>
          <p className="text-forest-300 text-sm mt-1">{success.co2} kg CO₂e logged</p>
        </div>
        {success.isLowCarbon && (
          <div className="bg-forest-500/15 border border-forest-400/30 rounded-xl px-4 py-3 w-full">
            <p className="text-forest-300 text-sm font-medium flex items-center justify-center gap-2">
              <Leaf size={14} /> Low-carbon bonus: <span className="text-white font-bold">+{points.lowCarbon} pts extra!</span>
            </p>
          </div>
        )}
        <div className="flex items-center gap-2 text-xs text-forest-500">
          <Zap size={12} className="text-amber-400" />
          <span>
            {success.pointsEarned > 0
              ? `+${success.pointsEarned} points earned`
              : success.dailyCapReached
                ? `Daily points limit reached (${points.dailyCap} scoring entries per day)`
                : 'Logged. Points are only awarded for today and yesterday.'}
          </span>
        </div>
      </>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-md z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-forest-900 border border-white/10 rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[92vh]">

        <div className="flex items-center justify-between p-5 border-b border-white/10 shrink-0">
          <div>
            <h2 className="font-bold text-lg text-white">Log an Activity</h2>
            <p className="text-xs text-forest-400 mt-0.5">
              +{points.perEntry} pts per entry · +{points.lowCarbon} bonus for activities ≤ {points.lowCarbonThresholdKg} kg CO₂e
            </p>
          </div>
          <button onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-white/10 text-forest-400 hover:text-white transition-all flex items-center justify-center">
            <X size={18} />
          </button>
        </div>

        <div className="flex border-b border-white/10 shrink-0">
          {Object.entries(catalog.grouped).map(([id, t]) => (
            <button key={id} onClick={() => handleTabChange(id)}
              className={clsx(
                'flex-1 flex flex-col items-center gap-1 py-3 text-xs font-semibold transition-all',
                activeTab === id
                  ? 'text-forest-300 border-b-2 border-forest-400 bg-white/5'
                  : 'text-forest-500 hover:text-forest-300'
              )}>
              <span className="text-base">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto flex-1 p-5 space-y-4">

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {tab.options.map(opt => (
              <button key={opt.value} onClick={() => handleSelect(opt)}
                className={clsx(
                  'flex flex-col items-center gap-2 p-3 rounded-xl border-2 transition-all text-center',
                  selected?.value === opt.value
                    ? 'border-forest-400 bg-forest-500/20 scale-105'
                    : 'border-white/10 bg-white/3 hover:border-white/20 hover:bg-white/8'
                )}>
                <span className="text-2xl">{opt.emoji}</span>
                <span className={clsx(
                  'text-xs font-medium leading-tight',
                  selected?.value === opt.value ? 'text-white' : 'text-forest-300'
                )}>
                  {opt.label}
                </span>
                {opt.factor === 0 ? (
                  <span className="text-xs text-forest-400 font-bold">Zero CO₂</span>
                ) : (
                  <span className="text-xs text-forest-500">{formatFactor(opt)}</span>
                )}
              </button>
            ))}
          </div>

          <div>
            <label className="label">{UNIT_LABEL[selected?.unit] || 'Amount'}</label>
            <div className="relative">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max={selected?.maxQuantity}
                step="any"
                value={quantity}
                onChange={e => { setQuantity(e.target.value); setSaveError(''); }}
                placeholder={selected?.hint || 'Enter amount'}
                className="input pr-16"
                style={{ color: 'white', WebkitTextFillColor: 'white' }}
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-forest-400 font-semibold pointer-events-none">
                {UNIT_SYMBOL[selected?.unit] || selected?.unit}
              </span>
            </div>
            {selected?.source && (
              <p className="text-[10px] text-forest-600 mt-1.5">Factor source: {selected.source}</p>
            )}
          </div>

          {qtyNum > 0 && (
            <div className="rounded-xl border overflow-hidden transition-all"
              style={{ borderColor: level.color + '40', backgroundColor: level.color + '10' }}>
              <div className="flex items-center justify-between p-3 pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-lg">{level.icon}</span>
                  <div>
                    <p className="text-sm font-bold text-white">{estimatedCo2} kg CO₂e</p>
                    <p className="text-xs" style={{ color: level.color }}>{level.label}</p>
                  </div>
                </div>
                {isLowCarbon && (
                  <div className="flex items-center gap-1 bg-forest-500/20 px-2 py-1 rounded-full">
                    <Leaf size={10} className="text-forest-400" />
                    <span className="text-xs text-forest-300 font-bold">+{points.lowCarbon} bonus pts!</span>
                  </div>
                )}
              </div>
              {equivalents.length > 0 && (
                <div className="px-3 pb-3 space-y-1 border-t border-white/5 pt-2">
                  <p className="text-xs text-forest-500 mb-1">That's equivalent to:</p>
                  {equivalents.map((eq, i) => (
                    <p key={i} className="text-xs text-forest-300">{eq.icon} {eq.text}</p>
                  ))}
                </div>
              )}
            </div>
          )}

          {saveError && (
            <p role="alert" className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
              {saveError}
            </p>
          )}
        </div>

        <div className="p-5 pt-3 border-t border-white/5 shrink-0 flex gap-3">
          <button onClick={onClose} className="btn-secondary flex-1 py-3 text-sm">Cancel</button>
          <button
            onClick={handleSubmit}
            disabled={loading || !(qtyNum > 0)}
            className="btn-primary flex-1 py-3 text-sm disabled:opacity-40 disabled:cursor-not-allowed">
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Saving…
              </span>
            ) : (
              <span className="flex items-center justify-center gap-2">
                Save Activity
                {estimatedCo2 > 0 && <span className="text-xs opacity-70">({estimatedCo2} kg)</span>}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
