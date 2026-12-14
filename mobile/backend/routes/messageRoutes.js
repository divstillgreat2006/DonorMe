const express = require('express');
const router = express.Router();

let Notification = null;
try {
  Notification = require('../models/Notification');
} catch {
  Notification = null;
}

const messagesStore = [];

router.get('/', (req, res) => {
  const { recipientId, senderId } = req.query;
  let list = messagesStore;

  if (recipientId || senderId) {
    list = messagesStore.filter((m) => {
      const matchRecip = recipientId ? String(m.recipientId) === String(recipientId) : true;
      const matchSend = senderId ? String(m.senderId) === String(senderId) : true;
      return matchRecip && matchSend;
    });
  }

  return res.status(200).json({ messages: list });
});

router.post('/', async (req, res) => {
  try {
    const { recipientId, senderId, senderName, message, text, requestId } = req.body || {};
    const bodyText = String(message || text || '').trim();

    if (!bodyText) {
      return res.status(400).json({ message: 'Message text is required.' });
    }

    const newMsg = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      recipientId: String(recipientId || ''),
      senderId: String(senderId || ''),
      senderName: String(senderName || 'User'),
      message: bodyText,
      requestId: requestId || null,
      createdAt: new Date().toISOString(),
    };

    messagesStore.push(newMsg);

    if (Notification) {
      await Notification.create({
        recipientId: newMsg.recipientId || undefined,
        type: 'Message',
        title: `New message from ${newMsg.senderName}`,
        message: bodyText,
        isRead: false,
      }).catch(() => null);
    }

    return res.status(201).json({ message: 'Message sent.', data: newMsg });
  } catch (err) {
    console.error('Error sending message:', err);
    return res.status(500).json({ message: 'Failed to send message.' });
  }
});

module.exports = router;