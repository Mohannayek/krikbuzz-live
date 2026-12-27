const mongoose = require('mongoose');
const env = require('./env');

let memoryServer = null;
let connectionMode = 'disconnected';

async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return connectionMode;
  }

  let uri = env.mongodbUri;

  if (!uri) {
    if (!env.allowMemoryDb) {
      throw new Error('MONGODB_URI is required when ALLOW_MEMORY_DB is false.');
    }
    const { MongoMemoryServer } = require('mongodb-memory-server');
    console.warn(
      '[DB] MONGODB_URI not set — starting local mongodb-memory-server for development/testing.'
    );
    memoryServer = await MongoMemoryServer.create({
      instance: { dbName: 'krikbuzz' },
    });
    uri = memoryServer.getUri();
    connectionMode = 'memory';
  } else {
    connectionMode = 'atlas';
  }

  mongoose.connection.on('error', (err) => {
    console.error('[DB] Mongoose connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[DB] Mongoose disconnected.');
  });

  await mongoose.connect(uri, {
    maxPoolSize: 15,
    serverSelectionTimeoutMS: 10000,
  });

  console.log(`[DB] Connected to MongoDB (${connectionMode}).`);
  return connectionMode;
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
  connectionMode = 'disconnected';
}

function getDBStatus() {
  const ready = mongoose.connection.readyState === 1;
  return {
    connected: ready,
    state: ready ? 'connected' : 'disconnected',
    mode: connectionMode,
  };
}

module.exports = { connectDB, disconnectDB, getDBStatus };
