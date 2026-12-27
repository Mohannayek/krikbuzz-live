const express = require('express');
const { z } = require('zod');
const { requireAuth } = require('../middleware/auth');
const { postChatMessage, getRecentChat } = require('../services/chatService');

const router = express.Router({ mergeParams: true });

const chatSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(400, 'Message cannot exceed 400 characters'),
});

router.get('/chat', async (req, res, next) => {
  try {
    const data = await getRecentChat(req.params.id, req.query.limit);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.post('/chat', requireAuth, async (req, res, next) => {
  try {
    const data = chatSchema.parse(req.body);
    const result = await postChatMessage({
      matchId: req.params.id,
      user: req.user,
      message: data.message,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
