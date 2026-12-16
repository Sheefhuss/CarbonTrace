require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const { sequelize } = require('./models');
const logger = require('./utils/logger');
const { authenticate, tokenFromCookieHeader } = require('./middleware/auth');
const { aiGuard } = require('./middleware/aiGuard');

const authRoutes = require('./routes/auth_backend.js');
const userRoutes = require('./routes/users');
const emissionRoutes = require('./routes/emissions');
const activityRoutes = require('./routes/activities');
const dashboardRoutes = require('./routes/dashboard');
const aiRoutes = require('./routes/aiTips.route');
const { errorHandler } = require('./middleware/errorHandler');

const isProd = process.env.NODE_ENV === 'production';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  logger.error('JWT_SECRET must be set and at least 32 characters.');
  process.exit(1);
}
if (isProd && !process.env.FRONTEND_URL) {
  logger.error('FRONTEND_URL must be set in production (used for CORS and CSRF origin checks).');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5000;
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: process.env.FRONTEND_URL, credentials: true, methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'] },
});
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS) || 1);
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL, credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined', { stream: { write: (msg) => logger.info(msg.trim()) } }));
}

app.get('/health', (req, res) => res.json({ status: 'ok', uptime: process.uptime() }));

const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 200, standardHeaders: true, legacyHeaders: false });
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AI_RATE_LIMIT) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user?.id || req.ip}`,
  message: { error: 'Too many AI requests. Please try again later.', message: 'Too many AI requests. Please try again later.' },
});

app.use('/api', apiLimiter);
app.use(['/api/auth/login', '/api/auth/register', '/api/auth/forgot-password', '/api/auth/reset-password', '/api/auth/resend-verification'], authLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/emissions', emissionRoutes);
app.use('/api/activities', activityRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/ai', authenticate, aiLimiter, aiGuard, aiRoutes);

app.use(errorHandler);

const activeUsers = new Map();
const messageOwners = new Map();
const rememberMessage = (m, senderId) => {
  const id = m.id ?? m.messageId ?? m._id;
  if (id === undefined || id === null) return;
  messageOwners.set(String(id), { senderId, receiverId: m.receiverId });
  if (messageOwners.size > 5000) messageOwners.delete(messageOwners.keys().next().value);
};

io.use((socket, next) => {
  try {
    const cookieToken = tokenFromCookieHeader(socket.handshake.headers?.cookie);
    const token = cookieToken || socket.handshake.auth?.token;
    if (!token) return next(new Error('AUTH_REQUIRED'));
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!cookieToken && decoded.purpose !== 'socket') return next(new Error('AUTH_INVALID'));
    socket.data.userId = decoded.id;
    next();
  } catch {
    next(new Error('AUTH_INVALID'));
  }
});

io.on('connection', (socket) => {
  const userId = socket.data.userId;
  socket.join(`user:${userId}`);

  socket.on('user_online', () => {
    activeUsers.set(socket.id, userId);
    io.emit('status_update', { userId, status: 'online' });
    socket.emit('sync_online_users', Array.from(new Set(activeUsers.values())));
  });

  socket.on('send_message', (messageData) => {
    if (!messageData || messageData.senderId !== userId || !messageData.receiverId) return;
    rememberMessage(messageData, userId);
    io.to(`user:${messageData.receiverId}`).emit('receive_message', messageData);
  });

  socket.on('delete_message', (payload) => {
    const key = String(payload && typeof payload === 'object' ? (payload.id ?? payload.messageId) : payload);
    const owner = messageOwners.get(key);
    if (owner && owner.senderId !== userId) return;
    io.to(`user:${userId}`).emit('message_deleted', payload);
    if (owner?.receiverId) io.to(`user:${owner.receiverId}`).emit('message_deleted', payload);
    messageOwners.delete(key);
  });

  socket.on('disconnect', () => {
    if (activeUsers.delete(socket.id)) {
      if (!Array.from(activeUsers.values()).includes(userId)) {
        io.emit('status_update', { userId, status: 'offline' });
      }
    }
  });
});

const startServer = async () => {
  try {
    await sequelize.authenticate();
    if (!isProd || process.env.DB_SYNC_ALTER === 'true') await sequelize.sync({ alter: true });
    server.listen(PORT, () => logger.info(`Server running on port ${PORT}`));

    if (process.env.ENABLE_CRON === 'true') {
      try {
        const mod = require('./utils/weeklyEmail');
        const start = mod.start || mod.startWeeklyEmail || mod.init || mod.schedule;
        if (typeof start === 'function') start();
        logger.info('Weekly email cron enabled');
      } catch (err) {
        logger.warn(`ENABLE_CRON=true but utils/weeklyEmail failed to load: ${err.message}`);
      }
    }
  } catch (err) {
    logger.error('Database connection failed:', err);
    process.exit(1);
  }
};

startServer();