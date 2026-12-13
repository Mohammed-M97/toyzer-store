import Redis from "ioredis"
import dotenv from "dotenv";

dotenv.config();

// redis is only used for cache + refresh tokens, the app should work without it
let redis = null;
let ready = false;
let errorLogged = false;

if (!process.env.UPSTASH_REDIS_URL) {
  console.warn('⚠️ UPSTASH_REDIS_URL is not set, running without cache');
} else {
  redis = new Redis(process.env.UPSTASH_REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 2,
    connectTimeout: 10000,
    retryStrategy: (times) => Math.min(times * 500, 5000),
  });

  // without this listener a redis error crashes the whole app
  redis.on('error', (error) => {
    ready = false;
    if (!errorLogged) {
      console.warn('⚠️ Redis connection failed, running without cache:', error.message);
      errorLogged = true;
    }
  });

  redis.on('ready', () => {
    ready = true;
    errorLogged = false;
    console.log('✅ Redis connected successfully');
  });

  redis.on('end', () => {
    ready = false;
  });

  redis.connect().catch(() => {});
}

export const isRedisAvailable = () => Boolean(redis) && ready;

// Helper functions for safe Redis operations
export const safeRedisGet = async (key) => {
  if (!isRedisAvailable()) return null;
  try {
    return await redis.get(key);
  } catch (error) {
    console.warn('Redis GET error:', error.message);
    return null;
  }
};

export const safeRedisSet = async (key, value, expiration = 3600) => {
  if (!isRedisAvailable()) return false;
  try {
    await redis.set(key, value, 'EX', expiration);
    return true;
  } catch (error) {
    console.warn('Redis SET error:', error.message);
    return false;
  }
};

export const safeRedisDel = async (key) => {
  if (!isRedisAvailable()) return false;
  try {
    await redis.del(key);
    return true;
  } catch (error) {
    console.warn('Redis DEL error:', error.message);
    return false;
  }
};

export { redis };
