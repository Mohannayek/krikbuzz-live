const mongoose = require('mongoose');

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true },
    userRole: { type: String, enum: ['fan', 'admin'], default: 'fan' },
    message: { type: String, required: true, trim: true, maxlength: 400 },
    moderationStatus: {
      type: String,
      enum: ['allowed'],
      default: 'allowed',
    },
    moderationSource: {
      type: String,
      enum: ['gemini', 'local'],
      default: 'local',
    },
  },
  {
    timestamps: true,
  }
);

chatMessageSchema.index({ matchId: 1, createdAt: -1 });

chatMessageSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: String(this._id),
    matchId: this.matchId,
    userId: String(this.userId),
    userName: this.userName,
    userRole: this.userRole,
    message: this.message,
    moderationStatus: this.moderationStatus,
    moderationSource: this.moderationSource,
    createdAt: this.createdAt,
  };
};

module.exports =
  mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);
