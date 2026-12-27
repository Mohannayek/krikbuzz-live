require('dotenv').config();

const isProd = process.env.NODE_ENV === 'production';

const env = {
  isProd,
  port: Number(process.env.PORT) || 3000,
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  allowMemoryDb:
    process.env.ALLOW_MEMORY_DB === 'true' ||
    (!isProd && process.env.ALLOW_MEMORY_DB !== 'false'),
  jwtSecret:
    process.env.JWT_SECRET ||
    (isProd ? '' : 'krikbuzz-dev-secret-change-in-production-min32chars'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  adminSignupCode: (process.env.ADMIN_SIGNUP_CODE || '').trim(),
  adminEmail: (process.env.ADMIN_EMAIL || (isProd ? '' : 'admin@krikbuzz.live')).trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || (isProd ? '' : 'AdminPassword123!'),
  adminName: process.env.ADMIN_NAME || 'Match Admin',
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  geminiAskModel: (process.env.GEMINI_ASK_MODEL || 'gemini-3.5-flash-lite').trim(),
  simulatorAutoStart: process.env.SIMULATOR_AUTO_START !== 'false',
  simulatorIntervalMs: Math.max(1000, Number(process.env.SIMULATOR_INTERVAL_MS) || 3000),
  demoMatchId: (process.env.DEMO_MATCH_ID || 'demo').trim(),
};

if (isProd && !env.jwtSecret) {
  throw new Error('JWT_SECRET environment variable must be set in production.');
}

if (isProd && !env.mongodbUri) {
  throw new Error('MONGODB_URI environment variable must be set in production.');
}

module.exports = env;
