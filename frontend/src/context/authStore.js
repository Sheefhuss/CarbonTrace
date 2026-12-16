import { create } from 'zustand';
import axios from 'axios';

axios.defaults.withCredentials = true;
axios.defaults.headers.common['X-Requested-With'] = 'XMLHttpRequest';

const errorMessage = (err, fallback) =>
  err.response?.data?.error ||
  err.response?.data?.message ||
  err.response?.data?.errors?.[0]?.msg ||
  fallback;

const session = (user) => ({ user, token: user ? 'session' : null });

const useAuthStore = create((set) => ({
  user: null,
  token: null,
  isLoading: false,
  isInitializing: true,

  initialize: async () => {
    try { localStorage.removeItem('token'); } catch {}
    try {
      const res = await axios.get('/api/auth/me');
      set({ ...session(res.data.user), isInitializing: false });
    } catch {
      set({ ...session(null), isInitializing: false });
    }
  },

  login: async (identifier, password) => {
    set({ isLoading: true });
    try {
      const res = await axios.post('/api/auth/login', { identifier, password });
      set({ ...session(res.data.user), isLoading: false });
      return { ok: true };
    } catch (err) {
      set({ isLoading: false });
      return { ok: false, error: errorMessage(err, 'Invalid credentials') };
    }
  },

  register: async (data) => {
    set({ isLoading: true });
    try {
      const res = await axios.post('/api/auth/register', data);
      set({ ...session(res.data.user), isLoading: false });
      return { ok: true };
    } catch (err) {
      set({ isLoading: false });
      return { ok: false, error: errorMessage(err, 'Registration failed') };
    }
  },

  refreshUser: async () => {
    try {
      const res = await axios.get('/api/auth/me');
      set(session(res.data.user));
    } catch (err) {
      console.error('Failed to refresh user', err);
    }
  },

  updateUser: (patch) => {
    set((state) => ({ user: state.user ? { ...state.user, ...patch } : state.user }));
  },

  getSocketToken: async () => (await axios.get('/api/auth/socket-token')).data.token,

  deleteAccount: async (password) => {
    set({ isLoading: true });
    try {
      await axios.delete('/api/auth/account', { data: { password } });
      try { localStorage.clear(); } catch {}
      set({ ...session(null), isLoading: false });
      return { ok: true };
    } catch (err) {
      set({ isLoading: false });
      return { ok: false, error: errorMessage(err, 'Could not delete account') };
    }
  },

  logout: async () => {
    try { await axios.post('/api/auth/logout', {}); } catch {}
    try { localStorage.removeItem('token'); } catch {}
    set(session(null));
  },
}));

export default useAuthStore;
