const Match = require('../models/Match');
const ChatMessage = require('../models/ChatMessage');
const { AppError } = require('../middleware/errorHandler');
const { moderateChatMessage } = require('./aiService');
const { broadcastEvent } = require('./wsHub');

const MAX_MESSAGES = 5;
const WINDOW_MS = 10 * 1000;

// Map<userId, number[]> timestamps of accepted/attempted chat messages inside window
const userWindows = new Map();

function checkRateLimit(userId) {
  const key = String(userId);
  const now = Date.now();
  const timestamps = (userWindows.get(key) || []).filter((ts) => now - ts < WINDOW_MS);

  if (timestamps.length >= MAX_MESSAGES) {
    const oldest = timestamps[0];
    const retryAfterMs = Math.max(100, WINDOW_MS - (now - oldest));
    userWindows.set(key, timestamps);
    return { allowed: false, retryAfterMs, remaining: 0 };
  }

  timestamps.push(now);
  userWindows.set(key, timestamps);
  return { allowed: true, retryAfterMs: 0, remaining: MAX_MESSAGES - timestamps.length };
}

function resetRateLimiter() {
  userWindows.clear();
}

async function postChatMessage({ matchId, user, message }) {
  const match = await Match.findOne({ matchId });
  if (!match) {
    throw new AppError(404, `Match "${matchId}" not found`, 'MATCH_NOT_FOUND');
  }

  const limit = checkRateLimit(user._id);
  if (!limit.allowed) {
    throw new AppError(
      429,
      `Rate limit exceeded: max ${MAX_MESSAGES} messages every ${WINDOW_MS / 1000} seconds.`,
      'RATE_LIMITED',
      { retryAfterMs: limit.retryAfterMs }
    );
  }

  const moderation = await moderateChatMessage(message);
  if (!moderation.allowed) {
    throw new AppError(
      422,
      `Message blocked by moderation: ${moderation.reason}`,
      'MODERATION_BLOCKED',
      { reason: moderation.reason, source: moderation.source }
    );
  }

  const doc = await ChatMessage.create({
    matchId,
    userId: user._id,
    userName: user.name,
    userRole: user.role,
    message,
    moderationStatus: 'allowed',
    moderationSource: moderation.source,
  });

  const publicMsg = doc.toPublicJSON();
  broadcastEvent(matchId, {
    type: 'chat',
    matchId,
    message: publicMsg,
  });

  return { message: publicMsg, remainingInWindow: limit.remaining };
}

async function getRecentChat(matchId, limit = 50) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
  const docs = await ChatMessage.find({ matchId })
    .sort({ createdAt: -1 })
    .limit(safeLimit);

  return {
    matchId,
    messages: docs.reverse().map((d) => d.toPublicJSON()),
  };
}

module.exports = {
  postChatMessage,
  getRecentChat,
  resetRateLimiter,
};
