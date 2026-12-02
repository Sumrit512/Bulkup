import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { connectDB, disconnectDB, isMongoConnected } from './config/db';
import pingRoutes from './routes/pingRoutes';
import pairRoutes from './routes/pairRoutes';
import { APP_CONFIG } from '@bulkup/shared';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json());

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
  res.json({
    status: 'ok',
    app: APP_CONFIG.appName,
    environment: process.env.NODE_ENV || 'development',
    mongoConfigured: Boolean(process.env.MONGODB_URI?.trim()),
    database: isMongoConnected() ? 'MongoDB Connected (2dsphere active)' : 'In-Memory Geospatial Fallback',
    timestamp: new Date().toISOString(),
  });
});

// Routes
app.use('/api/pings', pingRoutes);
app.use('/api/pairs', pairRoutes);

// Start Server
async function start() {
  await connectDB();
  const server = app.listen(PORT, () => {
    console.log(`\n🚀 [${APP_CONFIG.appName} Backend] running on http://localhost:${PORT}`);
    console.log(`📍 Geospatial endpoints ready: /api/pings/nearby`);
    console.log(`🤝 Pair matching endpoints ready: /api/pairs/request\n`);
  });

  const shutdown = async (signal: string) => {
    console.log(`\n[${signal}] Shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start();
