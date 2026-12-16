import React, { useState, useEffect, useRef } from 'react';
import { Plus, Trophy, Users, MessageCircle, Send, X, Leaf, CheckCircle, Lightbulb, RefreshCw, Settings as SettingsIcon } from 'lucide-react';
import { AvatarDisplay, AvatarPickerModal } from './AvatarComponents';
import SettingsModal from './SettingsModal';
import useAuthStore from '../context/authStore';
import { useAITips, clearAiTipsCache } from '../hooks/useData';
import { formatCO2, fmtDate, COUNTRY_AVERAGES, computeBadges, CHALLENGES, getCurrentWeekKey } from '../utils/helpers';
import axios from 'axios';
import clsx from 'clsx';
import socket from '../socket';

const DONUT_COLORS = ['#10b981', '#f59e0b', '#3b82f6', '#a855f7', '#ec4899'];

function CategoryDonutCard({ segments, totalKg }) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let cumulativeOffset = 0;

  return (
    <div className="bg-white/2 p-5 rounded-[28px] border border-white/5 shadow-xl">
      <h3 className="text-[11px] font-black text-forest-500 uppercase tracking-widest mb-4">
        Emissions Breakdown
      </h3>
      {totalKg <= 0 ? (
        <p className="text-xs text-forest-500 text-center py-8">No emission data to display yet.</p>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="relative w-36 h-36 shrink-0">
            <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="transparent"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="16"
              />
              {segments.map((seg, idx) => {
                const fraction = seg.kg / totalKg;
                const dashLength = fraction * circumference;
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += dashLength;
                return (
                  <circle
                    key={seg.label}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="transparent"
                    stroke={DONUT_COLORS[idx % DONUT_COLORS.length]}
                    strokeWidth="16"
                    strokeDasharray={`${dashLength} ${circumference}`}
                    strokeDashoffset={dashOffset}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="text-[10px] uppercase tracking-widest text-forest-500 font-black">Total</span>
              <span className="text-sm font-black text-white">{formatCO2(totalKg)}</span>
            </div>
          </div>
          <div className="flex-1 w-full space-y-2.5">
            {segments.map((seg, idx) => {
              const pct = Math.round((seg.kg / totalKg) * 100);
              return (
                <div key={seg.label} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }}
                    />
                    <span className="font-bold text-white">{seg.label}</span>
                  </div>
                  <span className="font-black text-forest-300">
                    {pct}% <span className="text-forest-500 font-bold">({formatCO2(seg.kg)})</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function getDateLabel(dateStr) {
  const today = new Date();
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  const d = new Date(dateStr);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  if (d.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

function FriendChatModal({ friend, currentUser, onClose, onlineUsers }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [deleteMenu, setDeleteMenu] = useState(null);
  const [chatError, setChatError] = useState('');
  const bottomRef = useRef(null);
  const isOnline = onlineUsers[friend.id] || false;

  useEffect(() => {
    axios.get(`/api/users/messages/${friend.id}`)
      .then(r => setMessages(r.data))
      .catch(() => setChatError('Could not load messages'));
  }, [friend.id]);

  useEffect(() => {
    const handleNew = (msg) => { if (msg.senderId === friend.id) setMessages(p => (p.find(m => m.id === msg.id) ? p : [...p, msg])); };
    const handleDel = (id) => setMessages(p => p.filter(m => m.id !== id));
    socket.on('receive_message', handleNew);
    socket.on('message_deleted', handleDel);
    return () => { socket.off('receive_message', handleNew); socket.off('message_deleted', handleDel); };
  }, [friend.id]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const send = async () => {
    if (!input.trim()) return;
    try {
      const res = await axios.post(`/api/users/messages/${friend.id}`, { text: input.trim() });
      setMessages(p => [...p, res.data]);
      socket.emit('send_message', res.data);
      setInput('');
      setChatError('');
    } catch (err) {
      setChatError(err.response?.data?.error || 'Message not sent');
    }
  };

  const del = async (id) => {
    try {
      await axios.delete(`/api/users/messages/${id}`);
      socket.emit('delete_message', id);
      setDeleteMenu(null);
      setMessages(p => p.filter(m => m.id !== id));
      setChatError('');
    } catch (err) {
      setChatError('Message not deleted');
    }
  };

  const grouped = [];
  let last = null;
  messages.forEach(m => {
    const l = getDateLabel(m.createdAt || m.date);
    if (l !== last) { grouped.push({ type: 'sep', label: l }); last = l; }
    grouped.push({ type: 'msg', data: m });
  });

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4" onClick={() => setDeleteMenu(null)}>
      <div className="w-full max-w-md bg-forest-900 border border-white/10 rounded-3xl flex flex-col h-[600px] shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 p-4 bg-white/5 border-b border-white/10">
          <div className="relative">
            <AvatarDisplay index={friend.avatarIndex} size="md" />
            <span className={clsx("absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-forest-900", isOnline ? "bg-green-500" : "bg-forest-700")} />
          </div>
          <div className="flex-1">
            <p className="font-bold text-white text-base">{friend.name}</p>
            <p className="text-xs text-forest-400 font-medium">{isOnline ? 'Online now' : 'Offline'}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full text-white transition-colors"><X size={20}/></button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2 scrollbar-hide">
          {grouped.map((item, i) => item.type === 'sep' ? (
            <div key={i} className="flex items-center py-4"><div className="flex-1 h-px bg-white/5"/><span className="text-[10px] uppercase text-forest-500 px-4 font-black tracking-widest">{item.label}</span><div className="flex-1 h-px bg-white/5"/></div>
          ) : (
            <div key={item.data.id} className={clsx('flex flex-col', item.data.senderId === currentUser.id ? 'items-end' : 'items-start')}>
              <div className="relative group max-w-[85%]">
                <div 
                  className={clsx('px-4 py-2.5 rounded-2xl text-sm transition-all', item.data.senderId === currentUser.id ? 'bg-forest-500 text-white rounded-tr-none' : 'bg-white/10 text-forest-100 rounded-tl-none')}
                  onClick={(e) => { e.stopPropagation(); if(item.data.senderId === currentUser.id) setDeleteMenu(deleteMenu === item.data.id ? null : item.data.id); }}
                >
                  {item.data.text}
                </div>
                {deleteMenu === item.data.id && (
                  <div className="absolute right-0 top-full mt-1 z-20">
                    <button onClick={() => del(item.data.id)} className="bg-red-500 text-white text-[10px] font-bold px-3 py-1.5 rounded-lg shadow-xl hover:bg-red-600 transition-colors">Delete for everyone</button>
                  </div>
                )}
              </div>
              <span className="text-[9px] text-forest-600 mt-1 px-1 font-bold">
                {new Date(item.data.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
        {chatError && <p role="alert" className="px-4 py-2 text-xs text-red-400">{chatError}</p>}
        <div className="p-4 bg-white/5 border-t border-white/10 flex gap-2">
          <input 
            value={input} 
            onChange={e => setInput(e.target.value)} 
            placeholder="Type your message..."
            className="flex-1 bg-forest-950/50 border border-white/5 rounded-2xl px-4 py-3 text-white text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 transition-all" 
            onKeyDown={e => e.key === 'Enter' && send()}
          />
          <button onClick={send} className="bg-forest-500 hover:bg-forest-400 p-3 rounded-2xl text-white transition-all active:scale-95 shadow-lg shadow-forest-500/20"><Send size={20}/></button>
        </div>
      </div>
    </div>
  );
}

const RANK_STYLES = [
  { badge: 'bg-amber-400 text-black', row: 'bg-amber-400/10 border-amber-400/30' },
  { badge: 'bg-slate-300 text-black', row: 'bg-slate-300/10 border-slate-300/25' },
  { badge: 'bg-orange-400 text-black', row: 'bg-orange-400/10 border-orange-400/25' },
];

function LeaderboardRow({ entry }) {
  const medal = RANK_STYLES[entry.rank - 1];
  return (
    <li className={clsx('flex items-center gap-3 p-3 rounded-[20px] border', medal ? medal.row : 'border-white/5', entry.isYou && 'ring-2 ring-forest-500')}>
      <span aria-label={`Rank ${entry.rank}`} className={clsx('shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-black tabular-nums', medal ? medal.badge : 'text-forest-500')}>{entry.rank}</span>
      <AvatarDisplay index={entry.avatarIndex} size="sm" />
      <div className="flex-1 min-w-0">
        <p className="flex items-center gap-2 text-sm font-bold text-white">
          <span className="truncate">{entry.username || 'Member'}</span>
          {entry.isYou && <span className="shrink-0 text-[10px] bg-forest-500 px-2 py-0.5 rounded-full font-black">You</span>}
        </p>
        <p className="flex flex-wrap gap-1.5 mt-1 text-[10px] font-bold text-forest-300">
          <span className="bg-white/5 px-2 py-0.5 rounded-full">🔥 {entry.streakDays}d</span>
          <span className="bg-white/5 px-2 py-0.5 rounded-full">⭐ {entry.points} pts</span>
          <span className="bg-white/5 px-2 py-0.5 rounded-full">+{entry.weeklyPoints} this week</span>
        </p>
      </div>
      <div className="text-right shrink-0">
        <p className="text-lg font-black text-white tabular-nums">{entry.score}</p>
        <p className="text-[10px] text-forest-500 font-bold">score</p>
      </div>
    </li>
  );
}

export default function IndividualDashboard({ setShowLogModal, emissions, emissionsLoading, refetch }) {
  const { user, updateUser, deleteAccount, isLoading: authLoading } = useAuthStore();
  const [activeTab, setActiveTab] = useState('overview');
  const [friends, setFriends] = useState([]);
  const [unread, setUnread] = useState({});
  const [online, setOnline] = useState({});
  const [friendCode, setFriendCode] = useState('');
  const [friendMsg, setFriendMsg] = useState('');
  const [chatFriend, setChatFriend] = useState(null);
  const [rankings, setRankings] = useState(null);
  const [rankingError, setRankingError] = useState(false);
  const [rankingScope, setRankingScope] = useState('global');
  const [bench, setBench] = useState(null);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const { tips, loading: tipsLoading, error: tipsError } = useAITips(emissions, user);
  const badges = computeBadges(user, emissions, bench || undefined);
  const weekKey = getCurrentWeekKey();

  const fetchLeaderboard = () => {
    axios.get('/api/dashboard/leaderboard')
      .then(r => { setRankings(r.data); setRankingError(false); })
      .catch(() => setRankingError(true));
  };

  useEffect(() => {
    if (!user?.id) return;
    const announce = () => socket.emit('user_online', user.id);
    socket.on('connect', announce);
    socket.on('status_update', ({ userId, status }) => setOnline(p => ({ ...p, [userId]: status === 'online' })));
    socket.on('sync_online_users', (ids) => { const s = {}; ids.forEach(id => s[id] = true); setOnline(s); });
    if (socket.connected) announce();
    return () => { socket.off('connect'); socket.off('status_update'); socket.off('sync_online_users'); };
  }, [user?.id]);

  useEffect(() => {
    axios.get('/api/users/friends').then(r => setFriends(r.data));
    axios.get('/api/users/messages/unread-counts').then(r => setUnread(r.data));
    fetchLeaderboard();
    axios.get('/api/emissions/catalog').then(r => setBench(r.data.benchmarks || null)).catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || emissionsLoading) return;
    axios.post('/api/users/challenges/claim')
      .then(({ data }) => {
        const { claimed, ...patch } = data;
        updateUser(patch);
      })
      .catch((err) => console.error('Failed to claim challenges', err));
  }, [user?.id, user?.streakDays, emissions.length, emissionsLoading]);

  useEffect(() => {
    if (activeTab === 'leaderboard') fetchLeaderboard();
  }, [activeTab]);

  const handlePrivacySaved = (patch) => {
    if (patch.leaderboardOptIn !== undefined || patch.friendsRankingOptIn !== undefined) fetchLeaderboard();
  };

  const handleDeleteAccount = async (password) => {
    const result = await deleteAccount(password);
    if (result?.ok) clearAiTipsCache();
    return result;
  };

  const addFriend = async (e) => {
    e.preventDefault();
    if (!friendCode.trim()) return;
    try {
      const res = await axios.post('/api/users/connect-friend', { friendCode });
      setFriendMsg(`✅ ${res.data.message}`); setFriendCode('');
      axios.get('/api/users/friends').then(r => setFriends(r.data));
      fetchLeaderboard();
    } catch (err) { setFriendMsg(`❌ ${err.response?.data?.error || 'Error adding friend'}`); }
  };

  const challenges = (CHALLENGES || []).map(c => {
    const progress = typeof c.check === 'function' ? c.check(emissions, user) : 0;
    const pct = Math.min(Math.round((progress / c.target) * 100), 100);
    const completed = user?.completedChallenges?.includes(`${c.id}_${weekKey}`) || pct >= 100;
    return { ...c, progress, pct, completed };
  });

  const groupedActivities = [];
  let lastActLabel = null;
  emissions.slice(0, 10).forEach(e => {
    const l = getDateLabel(e.date);
    if (l !== lastActLabel) { groupedActivities.push({ type: 'sep', label: l }); lastActLabel = l; }
    groupedActivities.push({ type: 'act', data: e });
  });

  const _n = new Date();
  const startOfMonth = `${_n.getFullYear()}-${String(_n.getMonth() + 1).padStart(2, '0')}-01`;
  const monthEmissions = emissions.filter(e => (e.date || '') >= startOfMonth);

  const categoryTotals = monthEmissions.reduce((acc, e) => {
    const key = (e.category || 'other').toLowerCase();
    acc[key] = (acc[key] || 0) + (parseFloat(e.co2eKg) || 0);
    return acc;
  }, {});

  const donutSegments = Object.entries(categoryTotals)
    .map(([cat, kg]) => ({
      label: cat.charAt(0).toUpperCase() + cat.slice(1),
      kg,
    }))
    .filter(d => d.kg > 0)
    .sort((a, b) => b.kg - a.kg);

  const donutTotalKg = donutSegments.reduce((s, d) => s + d.kg, 0);

  const monthlyKg = monthEmissions.reduce((s, e) => s + (parseFloat(e.co2eKg) || 0), 0);
  const countryAvg = bench?.countryKgPerMonth
    ?? COUNTRY_AVERAGES[user?.country]?.kgPerMonth
    ?? COUNTRY_AVERAGES.WORLD.kgPerMonth;
  const targetMonthly = bench?.targetKgPerMonth ?? 208;
  const dayOfMonth = _n.getDate();
  const daysInMonth = new Date(_n.getFullYear(), _n.getMonth() + 1, 0).getDate();
  const projectedMonthKg = monthlyKg > 0 ? (monthlyKg / dayOfMonth) * daysInMonth : 0;

  const displayTips = tips && tips.length > 0 ? tips : FALLBACK_TIPS_STATIC;

  const isGlobal = rankingScope === 'global';
  const rankingRows = (isGlobal ? rankings?.leaderboard : rankings?.friendsLeaderboard) || [];
  const ownRowBelow = isGlobal && rankings?.yourEntry && !rankingRows.some(r => r.isYou) ? rankings.yourEntry : null;

  return (
    <div className="space-y-6 pb-24 max-w-4xl mx-auto">
      {chatFriend && <FriendChatModal friend={chatFriend} currentUser={user} onClose={() => setChatFriend(null)} onlineUsers={online} />}
      {showAvatarModal && <AvatarPickerModal current={user?.avatarIndex} onClose={() => setShowAvatarModal(false)} onSave={async (idx) => { updateUser({ avatarIndex: idx }); setShowAvatarModal(false); await axios.put('/api/auth/profile', { avatarIndex: idx }); }} />}
      {showSettings && (
        <SettingsModal
          user={user}
          updateUser={updateUser}
          onClose={() => setShowSettings(false)}
          onEditAvatar={() => { setShowSettings(false); setShowAvatarModal(true); }}
          onPrivacySaved={handlePrivacySaved}
          onDeleteAccount={handleDeleteAccount}
          isDeleting={authLoading}
        />
      )}

      <div className="flex items-center justify-between px-2">
        <div className="flex items-center gap-4">
          <button onClick={() => setShowAvatarModal(true)} className="relative group rounded-2xl overflow-hidden shadow-xl ring-2 ring-white/5 transition-all hover:ring-forest-500">
            <AvatarDisplay index={user?.avatarIndex} size="lg" />
            <div className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity font-black text-white text-[10px] uppercase tracking-widest">Edit</div>
          </button>
          <div>
            <h1 className="text-2xl font-black text-white tracking-tight">Hi, {user?.name?.split(' ')[0]} 👋</h1>
            <div className="flex items-center gap-2 mt-1">
              <span className="bg-orange-500/20 border border-orange-500/30 text-orange-400 text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-widest shadow-sm">🔥 {user?.streakDays ?? 0}d Streak</span>
              <span className="bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-widest shadow-sm">⭐ {user?.points || 0} Points</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowSettings(true)} aria-label="Settings" title="Settings" className="bg-white/5 hover:bg-white/10 text-forest-300 p-3.5 rounded-2xl border border-white/5"><SettingsIcon size={24}/></button>
          <button onClick={() => setShowLogModal(true)} className="bg-forest-500 hover:bg-forest-400 text-white p-3.5 rounded-2xl shadow-lg shadow-forest-500/20 transition-all active:scale-90"><Plus size={24}/></button>
        </div>
      </div>

      <div className="bg-gradient-to-br from-forest-800/80 to-forest-950/90 p-6 rounded-[32px] border border-white/5 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 p-8 opacity-10"><Leaf size={120} className="text-white rotate-12"/></div>
        <div className="relative z-10">
          <div className="flex justify-between items-end mb-6">
            <div>
              <p className="text-[10px] text-forest-400 uppercase tracking-[0.3em] font-black mb-1">Monthly Emissions</p>
              <p className="text-4xl font-black text-white tracking-tighter">{formatCO2(monthlyKg)}</p>
            </div>
            <div className="text-right">
              <p className={clsx('text-sm font-black uppercase tracking-widest', projectedMonthKg < countryAvg ? 'text-forest-400' : 'text-amber-400')}>
                {projectedMonthKg < countryAvg ? 'Good Performance' : 'High Usage'}
              </p>
              <p className="text-[11px] text-forest-500 font-bold mt-1">{Math.round(Math.abs((projectedMonthKg - countryAvg)/countryAvg)*100)}% {projectedMonthKg < countryAvg ? 'below' : 'above'} {bench?.country && bench.country !== 'IND' ? 'world' : 'your country'} avg (projected)</p>
            </div>
          </div>
          <div className="h-3 bg-black/30 rounded-full overflow-hidden border border-white/5">
            <div className="h-full bg-forest-500 shadow-[0_0_15px_rgba(64,146,109,0.6)] transition-all duration-1000" style={{ width: `${Math.min((projectedMonthKg/countryAvg)*100, 100)}%` }}/>
          </div>
          <p className="text-[10px] text-forest-600 font-bold mt-2">Projected from your daily average · {bench?.country && bench.country !== 'IND' ? 'world' : 'country'} avg {countryAvg} kg · 1.5 °C-aligned 2030 target {targetMonthly} kg per month</p>
        </div>
      </div>

      <div className="flex gap-1.5 bg-white/5 p-1.5 rounded-[20px] overflow-x-auto scrollbar-hide border border-white/5 shadow-inner">
        {['overview', 'logs', 'challenges', 'leaderboard', 'friends', 'badges'].map(t => (
          <button 
            key={t} 
            onClick={() => setActiveTab(t)} 
            className={clsx('flex-1 py-2.5 px-5 rounded-[14px] text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap', activeTab === t ? 'bg-forest-500 text-white shadow-lg' : 'text-forest-500 hover:text-white hover:bg-white/5')}
          >
            {t === 'logs' ? 'activity logs' : t}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="grid gap-4 animate-in fade-in slide-in-from-bottom-2 duration-500">
          <CategoryDonutCard segments={donutSegments} totalKg={donutTotalKg} />
          <div className="bg-white/2 p-5 rounded-[28px] border border-white/5 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-[11px] font-black text-forest-500 uppercase tracking-widest flex items-center gap-2">
                  <Lightbulb size={14} /> Smart Recommendations
                </h3>
                <p className="text-[10px] text-forest-400 font-semibold mt-0.5">
                  {tipsError === 'AI_DISABLED' ? 'Default tips (AI coaching off)' : tipsError ? 'Default tips (AI unavailable)' : 'AI-generated · personalized insights'}
                </p>
              </div>
              <span className="text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full bg-forest-500/15 text-forest-300 border border-forest-500/30">
                {tipsError ? 'Default' : 'AI-generated'}
              </span>
            </div>
            {tipsLoading ? (
              <div className="space-y-3"><div className="h-16 bg-white/5 rounded-2xl animate-pulse"/><div className="h-16 bg-white/5 rounded-2xl animate-pulse"/></div>
            ) : (
              <div className="space-y-3">
                {displayTips.map((t, i) => (
                  <div key={i} className="flex items-start justify-between gap-4 p-4 rounded-2xl bg-white/5 border border-white/5 hover:bg-white/8 transition-all group">
                    <div className="flex gap-4">
                      <span className="text-3xl transition-transform group-hover:scale-110 duration-300">{t.icon}</span>
                      <div><p className="text-sm font-bold text-white mb-1">{t.title}</p><p className="text-xs text-forest-300 leading-relaxed font-medium">{t.desc}</p></div>
                    </div>
                    {t.saving && (
                      <span className="shrink-0 text-[10px] font-black text-forest-300 bg-forest-500/15 border border-forest-500/25 px-2.5 py-1 rounded-xl">
                        {t.saving}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className="w-full bg-white/2 hover:bg-white/5 p-4 rounded-[28px] border border-white/5 shadow-xl flex items-center justify-between transition-all active:scale-[0.99]"
          >
            <span className="text-[11px] font-black text-forest-500 uppercase tracking-widest">Activity Logs</span>
            <span className="text-[10px] font-black text-forest-300 uppercase tracking-widest">View →</span>
          </button>
        </div>
      )}

      {activeTab === 'logs' && (
        <div className="grid gap-4 animate-in fade-in slide-in-from-bottom-2 duration-500">
          <div className="bg-white/2 p-5 rounded-[28px] border border-white/5 shadow-xl">
            <h3 className="text-[11px] font-black text-forest-500 uppercase tracking-widest mb-4">Activity Logs</h3>
            <div className="space-y-1">
              {groupedActivities.map((item, i) => item.type === 'sep' ? (
                <div key={i} className="flex items-center py-3 first:pt-0">
                  <div className="flex-1 h-px bg-white/5"/><span className="text-[9px] uppercase text-forest-600 px-3 font-black tracking-widest">{item.label}</span><div className="flex-1 h-px bg-white/5"/>
                </div>
              ) : (
                <div key={item.data.id} className="flex justify-between items-center py-3 group hover:bg-white/2 rounded-xl px-2 -mx-2 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 bg-forest-500/10 rounded-xl flex items-center justify-center text-forest-500 font-black capitalize text-xs">{item.data.category.charAt(0)}</div>
                    <div><p className="text-sm font-bold text-white capitalize">{item.data.category}</p><p className="text-[9px] text-forest-600 font-bold uppercase mt-0.5 tracking-tighter">{item.data.subCategory || 'General Entry'}</p></div>
                  </div>
                  <span className="text-sm font-black text-white bg-white/5 px-3 py-1.5 rounded-xl border border-white/5">{formatCO2(item.data.co2eKg)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'challenges' && (
        <div className="grid gap-3 animate-in fade-in slide-in-from-bottom-2 duration-500">
          <div className="flex items-center justify-between px-2 mb-2">
            <p className="text-[10px] font-bold text-forest-600 uppercase tracking-widest">Active Weekly Tasks</p>
            <RefreshCw size={12} className="text-forest-600" />
          </div>
          {challenges.map(c => (
            <div key={c.id} className={clsx('p-5 rounded-[28px] border transition-all duration-500', c.completed ? 'bg-forest-500/10 border-forest-500/40' : 'bg-white/2 border-white/5')}>
              <div className="flex items-start justify-between mb-4">
                <div className="flex gap-4">
                  <div className="w-14 h-14 bg-black/20 rounded-2xl flex items-center justify-center text-3xl shadow-inner">{c.icon}</div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-white">{c.name}</p>
                      {c.completed && <CheckCircle size={14} className="text-forest-400" />}
                    </div>
                    <p className="text-xs text-forest-400 mt-1 font-medium">{c.desc}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-black text-amber-400 uppercase tracking-widest">+{c.points} pts</p>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-[10px] text-forest-500 font-black uppercase tracking-tighter">
                  <span>Progress: {c.progress} / {c.target} {c.unit}</span>
                  <span className={c.completed ? 'text-forest-400' : ''}>{c.pct}%</span>
                </div>
                <div className="h-2 bg-black/20 rounded-full overflow-hidden border border-white/5">
                  <div className={clsx('h-full transition-all duration-1000', c.completed ? 'bg-forest-500' : 'bg-forest-300')} style={{ width: `${c.pct}%` }}/>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'friends' && (
        <div className="grid gap-4 animate-in fade-in slide-in-from-bottom-2 duration-500">
          <div className="bg-white/2 p-6 rounded-[28px] border border-white/5 text-center shadow-xl">
            <p className="text-[10px] text-forest-500 uppercase tracking-[0.3em] mb-3 font-black">Your Unique Code</p>
            <p className="text-3xl font-black text-white tracking-[0.4em] font-mono select-all cursor-copy">{user?.friendCode}</p>
          </div>
          <div className="bg-white/2 p-5 rounded-[28px] border border-white/5 shadow-xl">
            <h3 className="text-[11px] font-black text-forest-500 uppercase tracking-widest mb-4">Connect with Friends</h3>
            <form onSubmit={addFriend} className="flex gap-2">
              <input 
                value={friendCode} 
                onChange={e => setFriendCode(e.target.value.toUpperCase())} 
                placeholder="Paste 8-char code here" 
                maxLength={8} 
                className="flex-1 bg-forest-950/50 border border-white/10 rounded-2xl px-5 py-3.5 text-white text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-forest-500 transition-all placeholder:text-forest-800" 
              />
              <button type="submit" className="bg-forest-500 hover:bg-forest-400 text-white px-6 rounded-2xl text-[11px] font-black uppercase tracking-widest shadow-lg shadow-forest-500/20 transition-all active:scale-95">Add</button>
            </form>
            {friendMsg && <p className={clsx("text-[10px] mt-3 font-black uppercase tracking-widest text-center", friendMsg.includes('✅') ? "text-forest-400" : "text-red-400")}>{friendMsg}</p>}
          </div>
          <div className="space-y-3">
            {friends.map(f => (
              <div key={f.id} className="bg-white/2 p-4 rounded-[24px] flex items-center justify-between border border-white/5 hover:bg-white/5 transition-all group shadow-md">
                <div className="flex items-center gap-4">
                  <div className="relative">
                    <AvatarDisplay index={f.avatarIndex} size="md" />
                    {online[f.id] && <div className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-green-500 rounded-full border-2 border-forest-950 ring-2 ring-green-500/20"/>}
                  </div>
                  <div>
                    <p className="text-sm font-black text-white">{f.name}</p>
                    <p className="text-[10px] text-forest-500 font-bold uppercase mt-0.5 tracking-wider">🔥 {f.streakDays || 0}d · ⭐ {f.points}pts</p>
                  </div>
                </div>
                <button 
                  onClick={() => { setChatFriend(f); setUnread(p => ({ ...p, [f.id]: 0 })); }} 
                  className="relative bg-forest-500/10 hover:bg-forest-500/20 p-3 rounded-2xl text-forest-400 border border-white/5 transition-all active:scale-90"
                >
                  <MessageCircle size={20} />
                  {unread[f.id] > 0 && <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[9px] font-black px-2 py-0.5 rounded-full shadow-lg ring-2 ring-forest-900 animate-bounce">{unread[f.id]}</span>}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'leaderboard' && (
        <div className="w-full max-w-xl mx-auto bg-white/2 p-4 sm:p-6 rounded-[32px] border border-white/5 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="text-sm font-black text-white flex items-center gap-2"><Trophy size={16} className="text-amber-400" /> Ranking</h3>
            <div role="group" aria-label="Ranking scope" className="flex gap-1 bg-white/5 p-1 rounded-full">
              {[['global', 'Global'], ['friends', 'Friends']].map(([id, label]) => (
                <button key={id} type="button" aria-pressed={rankingScope === id} onClick={() => setRankingScope(id)} className={clsx('px-4 py-1.5 rounded-full text-xs font-black', rankingScope === id ? 'bg-forest-500 text-white' : 'text-forest-300 hover:text-white')}>{label}</button>
              ))}
            </div>
          </div>
          {(isGlobal ? user?.leaderboardOptIn : user?.friendsRankingOptIn) !== true && (
            <p className="text-xs text-forest-300 mb-4">
              {isGlobal ? 'You are hidden from this ranking.' : 'Only you can see your row. Friends can’t see you here.'}{' '}
              <button type="button" onClick={() => setShowSettings(true)} className="underline font-bold text-white">Change in Settings</button>
            </p>
          )}
          {rankingError && <p role="alert" className="text-xs font-bold text-red-400 mb-3">Could not load rankings. Reopen this tab to try again.</p>}
          {!rankings && !rankingError && <p className="text-xs text-forest-400">Loading rankings…</p>}
          <ol className="space-y-2">
            {rankingRows.map(entry => <LeaderboardRow key={entry.id} entry={entry} />)}
          </ol>
          {ownRowBelow && <ol className="mt-4 pt-4 border-t border-white/10"><LeaderboardRow entry={ownRowBelow} /></ol>}
          {rankings && isGlobal && rankingRows.length === 0 && <p className="text-xs text-forest-400">No one is on the global ranking yet.</p>}
          {rankings && !isGlobal && !rankingRows.some(r => !r.isYou) && (
            <p className="text-xs text-forest-400 mt-3">
              No friends to compare with yet. Friends appear once they turn on friends rankings.{' '}
              <button type="button" onClick={() => setActiveTab('friends')} className="underline font-bold text-white">Add friends</button>
            </p>
          )}
        </div>
      )}

      {activeTab === 'badges' && (
        <div className="grid grid-cols-3 gap-4 animate-in fade-in slide-in-from-bottom-2 duration-500">
          {badges.map(b => (
            <div 
              key={b.id} 
              className={clsx(
                'p-5 rounded-[28px] border flex flex-col items-center justify-center transition-all duration-700 shadow-lg', 
                b.earned ? 'bg-gradient-to-br from-forest-500/20 to-forest-500/5 border-forest-500/40 opacity-100 scale-100' : 'bg-white/2 border-white/5 opacity-30 grayscale scale-95'
              )}
            >
              <div className="text-4xl mb-3 drop-shadow-lg">{b.icon}</div>
              <p className="text-[10px] font-black text-white uppercase leading-tight tracking-tighter text-center">{b.name}</p>
              <div className="mt-2 h-1 w-8 bg-white/10 rounded-full overflow-hidden">
                {b.earned && <div className="h-full bg-forest-400 w-full animate-pulse"/>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const FALLBACK_TIPS_STATIC = [
  { icon: '🚗', title: 'Reduce short car trips', desc: 'Walk or cycle for trips under 2 km to significantly cut fuel emissions.' },
  { icon: '🥗', title: 'Try meat-free days', desc: 'Cutting meat twice a week is one of the highest-impact diet changes you can make.' },
  { icon: '💡', title: 'Switch to LED lighting', desc: 'LED bulbs use 75% less energy than old bulbs — easy swap, big impact.' },
];

const BADGE_MAP = {
  first_log:'🌱', week_streak:'🔥', month_streak:'⚡', ten_logs:'📊', fifty_logs:'🏆', below_avg:'🌍', offset_1t:'🌲', quiz_done:'📝', veg_week:'🥗', no_car:'🚶', century:'💯', friend_made:'🤝',
};
const getBadgeIcon = (id) => BADGE_MAP[id] || '🏅';