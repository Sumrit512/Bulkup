import dns from 'dns';
import mongoose from 'mongoose';

let isConnected = false;

export async function connectDB(): Promise<boolean> {
  const envUri = process.env.MONGODB_URI?.trim();
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd && !envUri) {
    console.warn('[MongoDB] MONGODB_URI is not set in production. Running in In-Memory Geospatial mode (data will not persist across restarts).');
    isConnected = false;
    return false;
  }

  const mongoUri = envUri || 'mongodb://127.0.0.1:27017/bulkup';
  const connectOpts: mongoose.ConnectOptions = {
    serverSelectionTimeoutMS: envUri ? 6000 : 2500,
    maxPoolSize: 10,
  };

  try {
    mongoose.set('strictQuery', false);
    await mongoose.connect(mongoUri, connectOpts);
    isConnected = true;
    console.log(`[MongoDB] Connected successfully (${envUri ? 'Atlas / Custom URI' : 'Local MongoDB'})`);
    return true;
  } catch (error: any) {
    const msg = error?.message || '';
    const isSrvDnsError =
      mongoUri.startsWith('mongodb+srv://') &&
      (msg.includes('querySrv') || msg.includes('ECONNREFUSED') || msg.includes('ETIMEOUT') || msg.includes('ESERVFAIL'));

    // Node.js c-ares SRV lookups on some Windows/ISP setups default to an unreachable local resolver;
    // retry once with public DNS (8.8.8.8 / 1.1.1.1) before falling back to in-memory mode.
    if (isSrvDnsError) {
      try {
        console.warn(`[MongoDB] Default DNS SRV lookup failed (${msg}). Retrying with public DNS (8.8.8.8, 1.1.1.1)...`);
        dns.setServers(['8.8.8.8', '1.1.1.1']);
        await mongoose.connect(mongoUri, connectOpts);
        isConnected = true;
        console.log('[MongoDB] Connected successfully to Atlas via public DNS!');
        return true;
      } catch (retryError: any) {
        console.warn(`[MongoDB] Could not connect to MongoDB (${retryError.message}).`);
      }
    } else {
      console.warn(`[MongoDB] Could not connect to MongoDB (${msg}).`);
    }

    console.warn('[MongoDB] Running in In-Memory Geospatial mode. All features work immediately!');
    isConnected = false;
    return false;
  }
}

export async function disconnectDB(): Promise<void> {
  if (isConnected) {
    await mongoose.disconnect();
    isConnected = false;
  }
}

export function isMongoConnected(): boolean {
  return isConnected;
}

/**
 * Test helper: connects to an explicit URI (never MONGODB_URI) and flips the connected flag.
 * Only used by scripts/chat-test.ts, which refuses any database whose name does not start with "test".
 */
export async function connectTestDB(uri: string): Promise<void> {
  mongoose.set('strictQuery', false);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000, maxPoolSize: 5 });
  isConnected = true;
}
