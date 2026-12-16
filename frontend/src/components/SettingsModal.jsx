import React, { useState, useEffect } from 'react';
import { X, Trash2 } from 'lucide-react';
import axios from 'axios';
import clsx from 'clsx';
import { AvatarDisplay } from './AvatarComponents';
import { clearAiTipsCache } from '../hooks/useData';

function DeleteAccountModal({ onClose, onConfirm, isLoading }) {
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (confirmText.trim() !== 'DELETE') {
      setError('Type DELETE to confirm');
      return;
    }
    if (!password) {
      setError('Password is required');
      return;
    }
    setError('');
    const result = await onConfirm(password);
    if (!result?.ok) {
      setError(result?.error || 'Could not delete account');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-forest-900 border border-red-500/30 rounded-3xl p-6 shadow-2xl space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black text-white">Delete Account Permanently</h3>
          <button onClick={onClose} className="p-1.5 hover:bg-white/10 rounded-full text-white transition-colors"><X size={18}/></button>
        </div>
        <p className="text-xs text-forest-300 leading-relaxed">
          Deleted immediately: your account, profile, emission logs, messages, points, badges and friend links.
        </p>
        <p className="text-xs text-forest-300 leading-relaxed">
          Retained: a security audit record that the deletion took place (no name, email or emission data). This cannot be undone.
        </p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-forest-400 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full bg-forest-950/60 border border-white/10 rounded-2xl px-4 py-3 text-white text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-forest-400 mb-1">Type DELETE to confirm</label>
            <input
              type="text"
              value={confirmText}
              onChange={e => setConfirmText(e.target.value)}
              placeholder="DELETE"
              className="w-full bg-forest-950/60 border border-white/10 rounded-2xl px-4 py-3 text-white text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>
          {error && <p role="alert" className="text-xs text-red-400 font-bold">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-2xl text-xs font-bold text-forest-300 hover:bg-white/5">Cancel</button>
            <button
              type="submit"
              disabled={isLoading}
              className="bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white px-5 py-2.5 rounded-2xl text-xs font-black uppercase tracking-widest transition-all"
            >
              {isLoading ? 'Deleting...' : 'Delete Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PrivacyToggle({ label, desc, checked, onChange, busy }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-bold text-white">{label}</p>
        <p className="text-xs text-forest-400 mt-1">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={busy}
        onClick={() => onChange(!checked)}
        className={clsx('shrink-0 w-12 h-7 rounded-full p-1 transition-all disabled:opacity-50', checked ? 'bg-forest-500' : 'bg-white/10')}
      >
        <span className={clsx('block w-5 h-5 rounded-full bg-white transition-transform', checked ? 'translate-x-5' : 'translate-x-0')} />
      </button>
    </div>
  );
}

function PrivacyCard({ user, updateUser, onPrivacySaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (patch) => {
    setBusy(true);
    setError('');
    try {
      const res = await axios.put('/api/auth/profile', patch);
      const savedUser = res.data?.user || {};
      updateUser({
        leaderboardOptIn: savedUser.leaderboardOptIn ?? patch.leaderboardOptIn,
        friendsRankingOptIn: savedUser.friendsRankingOptIn ?? patch.friendsRankingOptIn,
        aiCoachingEnabled: savedUser.aiCoachingEnabled ?? patch.aiCoachingEnabled,
      });
      if (patch.aiCoachingEnabled === false) clearAiTipsCache();
      if (onPrivacySaved) onPrivacySaved(patch);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save privacy settings');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white/2 p-5 rounded-[28px] border border-white/5 shadow-xl space-y-4">
      <h3 className="text-[11px] font-black text-forest-500 uppercase tracking-widest">Privacy</h3>
      <PrivacyToggle
        label="Show me on the global leaderboard"
        desc="Off by default. When on, others see your username, avatar, score, points and streak."
        checked={user?.leaderboardOptIn === true}
        busy={busy}
        onChange={(v) => save({ leaderboardOptIn: v })}
      />
      <PrivacyToggle
        label="Show me in friends rankings"
        desc="Off by default. When on, your friends see your username, avatar, score, points and streak."
        checked={user?.friendsRankingOptIn === true}
        busy={busy}
        onChange={(v) => save({ friendsRankingOptIn: v })}
      />
      <PrivacyToggle
        label="AI coaching"
        desc="Tips and CarbonBot are generated by a third-party AI provider (Groq) that may process data outside India. Only your monthly totals by category, streak length and country are sent, never your name, email, friend code or exact location."
        checked={user?.aiCoachingEnabled !== false}
        busy={busy}
        onChange={(v) => save({ aiCoachingEnabled: v })}
      />
      {error && <p role="alert" className="text-xs text-red-400 font-bold">{error}</p>}
    </div>
  );
}

export default function SettingsModal({ user, updateUser, onClose, onEditAvatar, onPrivacySaved, onDeleteAccount, isDeleting }) {
  const [showDelete, setShowDelete] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !showDelete) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, showDelete]);

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
        <div role="dialog" aria-modal="true" aria-label="Settings" onClick={(e) => e.stopPropagation()} className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-forest-950 border border-white/10 rounded-[32px] p-5 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-black text-white">Settings</h2>
            <button type="button" onClick={onClose} aria-label="Close settings" className="p-2 rounded-xl text-forest-300 hover:bg-white/10"><X size={20} /></button>
          </div>
          <button type="button" onClick={onEditAvatar} className="w-full flex items-center gap-4 p-4 rounded-[24px] bg-white/5 hover:bg-white/10 text-left">
            <AvatarDisplay index={user?.avatarIndex} size="lg" />
            <span>
              <span className="block text-sm font-bold text-white">{user?.name}</span>
              <span className="block text-xs text-forest-300">Change avatar</span>
            </span>
          </button>
          <PrivacyCard user={user} updateUser={updateUser} onPrivacySaved={onPrivacySaved} />
          <div className="p-5 rounded-[28px] border border-white/5 text-xs text-forest-300 leading-relaxed space-y-2">
            <h3 className="text-sm font-black text-white">How your data is used</h3>
            <p>The global ranking and friends rankings each have their own setting. Your friends list is separate from both.</p>
            <p>With AI coaching on, data sent to Groq may be processed outside India. Turning it off stops AI-generated tips.</p>
          </div>
          <div className="p-5 rounded-[28px] border border-red-500/15 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-black text-red-400">Delete account</h3>
              <p className="text-xs text-forest-400 mt-1">Permanently removes your account and associated data.</p>
            </div>
            <button type="button" onClick={() => setShowDelete(true)} className="flex items-center gap-2 bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 px-4 py-2.5 rounded-2xl text-xs font-black">
              <Trash2 size={14} /> Delete account
            </button>
          </div>
        </div>
      </div>
      {showDelete && <DeleteAccountModal onClose={() => setShowDelete(false)} onConfirm={onDeleteAccount} isLoading={isDeleting} />}
    </>
  );
}