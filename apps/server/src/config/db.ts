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

  try {
    mongoose.set('strictQuery', false);
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: envUri ? 5000 : 2500,
      maxPoolSize: 10,
    });
    isConnected = true;
    console.log(`[MongoDB] Connected successfully (${envUri ? 'Atlas / Custom URI' : 'Local MongoDB'})`);
    return true;
  } catch (error: any) {
    console.warn(`[MongoDB] Could not connect to MongoDB (${error.message}).`);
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
