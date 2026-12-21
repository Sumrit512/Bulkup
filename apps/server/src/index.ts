import http from 'http';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { connectDB, disconnectDB, isMongoConnected } from './config/db';
import authRoutes from './routes/authRoutes';
import userRoutes from './routes/userRoutes';
import whatsappRoutes from './routes/whatsappRoutes';
import pingRoutes from './routes/pingRoutes';
import pairRoutes from './routes/pairRoutes';
import orderRoutes from './routes/orderRoutes';
import { OrderService } from './services/orderService';
import { RequestExpiryService } from './services/requestExpiryService';
import { WhatsAppService } from './services/whatsappService';
import { SocketService } from './services/socketService';
import { PairService } from './services/pairService';
import { APP_CONFIG } from '@bulkup/shared';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Request logger for clean visibility
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[HTTP] ${req.method} ${req.originalUrl} ${res.statusCode} (${duration}ms)`);
  });
  next();
});

// Root & Health Info
app.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'cartpool-server',
    app: APP_CONFIG.appName,
    health: '/api/health',
  });
});

app.get('/api/health', (_req, res) => {
  const wa = WhatsAppService.getStatus();
  res.json({
    status: 'ok',
    app: APP_CONFIG.appName,
    environment: process.env.NODE_ENV || 'development',
    mongoConfigured: Boolean(process.env.MONGODB_URI?.trim()),
    database: isMongoConnected() ? 'MongoDB Connected (2dsphere active)' : 'In-Memory Geospatial Fallback',
    whatsapp: {
      status: wa.status,
      connected: wa.connected,
      connectedPhone: wa.connectedPhone,
    },
    timestamp: new Date().toISOString(),
  });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/pings', pingRoutes);
app.use('/api/pairs', pairRoutes);
app.use('/api/orders', orderRoutes);

// Start Server
async function start() {
  await connectDB();
  const httpServer = http.createServer(app);
  SocketService.init(httpServer, {
    canAccessPair: async (pairId, userId) => {
      const pair = await PairService.getById(pairId);
      if (!pair) return false;
      return pair.requesterId === userId || pair.targetUserId === userId;
    },
  });

  OrderService.startSweeper(); // auto refund / auto release timers
  RequestExpiryService.start(); // unmatched requests expire

  const server = httpServer.listen(PORT, () => {
    console.log(`\n🚀 [${APP_CONFIG.appName} Backend] running on http://localhost:${PORT}`);
    console.log(`📍 Geospatial endpoints ready: /api/pings/nearby`);
    console.log(`🤝 Pair matching endpoints ready: /api/pairs/request`);
    console.log(`💬 WhatsApp QR Link portal: http://localhost:${PORT}/api/whatsapp/qr\n`);
  });

  // Initialize WhatsApp Web QR client in the background so server startup stays non-blocking
  WhatsAppService.init().catch((err) => {
    console.warn('[WhatsApp] Background init error:', err?.message || err);
  });

  const shutdown = async (signal: string) => {
    console.log(`\n[${signal}] Shutting down gracefully...`);
    await SocketService.close();
    await WhatsAppService.stop();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start();
