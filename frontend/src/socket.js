import { io } from 'socket.io-client';
import useAuthStore from './context/authStore';

const legacyApi = import.meta.env.VITE_API_URL;
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL
  || (legacyApi ? legacyApi.replace(/\/api\/?$/, '') : undefined)
  || (import.meta.env.DEV ? 'http://localhost:5000' : undefined);

const socket = io(SOCKET_URL, {
  autoConnect: false,
  withCredentials: true,
  auth: async (cb) => {
    try {
      cb({ token: await useAuthStore.getState().getSocketToken() });
    } catch {
      cb({});
    }
  },
});

socket.on('connect_error', (err) => console.warn('Chat connection failed:', err.message));

export default socket;