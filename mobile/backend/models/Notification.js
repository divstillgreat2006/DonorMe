const express = require("express");
const Notification = require("../models/Notification");

const router = express.Router();

// GET /api/v1/notifications?recipientId=...
router.get("/", async (req, res) => {
  try {
    const filter = {};
    if (req.query.recipientId) {
      filter.recipient = req.query.recipientId;
    }

    const notifications = await Notification.find(filter).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: notifications.length,
      notifications,
    });
  } catch (error) {
    console.error("Fetch notifications error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load notifications.",
    });
  }
});

// PUT /api/v1/notifications/:id/read
router.put("/:id/read", async (req, res) => {
  try {
    const updated = await Notification.findByIdAndUpdate(
      req.params.id,
      { isRead: true },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Notification not found.",
      });
    }

    return res.status(200).json({
      success: true,
      notification: updated,
    });
  } catch (error) {
    console.error("Mark notification read error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update notification.",
    });
  }
});

module.exports = router;