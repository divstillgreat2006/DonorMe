const express = require("express");
const mongoose = require("mongoose");
const BloodRequest = require("../models/BloodRequest");
const Notification = require("../models/Notification");
const { DonorAccount } = require("../models/User");

const router = express.Router();

const ALLOWED_STATUSES = ["Active", "Pending", "Fulfilled", "Cancelled"];

function normalizeStatus(input) {
  if (!input || typeof input !== "string") return null;
  const cleaned = input.trim().toLowerCase();
  if (cleaned === "active") return "Active";
  if (cleaned === "pending") return "Pending";
  if (cleaned === "fulfilled") return "Fulfilled";
  if (cleaned === "cancelled" || cleaned === "canceled" || cleaned === "closed") {
    return "Cancelled";
  }
  return null;
}

const handleUpdateRequest = async (req, res) => {
  try {
    const updates = {};

    if (req.body.status !== undefined) {
      const normalizedStatus = normalizeStatus(req.body.status);
      if (!normalizedStatus || !ALLOWED_STATUSES.includes(normalizedStatus)) {
        return res.status(400).json({
          success: false,
          message: "Invalid request status.",
        });
      }
      updates.status = normalizedStatus;
    }

    if (req.body.patientName !== undefined) {
      updates.patientName = String(req.body.patientName).trim();
    }
    if (req.body.bloodType !== undefined) {
      updates.bloodType = String(req.body.bloodType).trim();
    }
    if (req.body.unitsNeeded !== undefined && req.body.unitsNeeded !== "") {
      updates.unitsNeeded = Number(req.body.unitsNeeded);
    }
    if (req.body.hospitalName !== undefined) {
      updates.hospitalName = String(req.body.hospitalName).trim();
    }
    if (req.body.location !== undefined) {
      updates.location = String(req.body.location).trim();
    }
    if (req.body.contactNumber !== undefined) {
      updates.contactNumber = String(req.body.contactNumber).trim();
    }
    if (req.body.urgency !== undefined) {
      updates.urgency = String(req.body.urgency).trim();
    }

    const notesValue =
      req.body.notes !== undefined
        ? req.body.notes
        : req.body.description !== undefined
        ? req.body.description
        : req.body.details !== undefined
        ? req.body.details
        : undefined;

    if (notesValue !== undefined) {
      updates.notes = String(notesValue).trim();
    }

    const updatedRequest = await BloodRequest.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    ).populate("requester", "fullName bloodType phoneNumber email role");

    if (!updatedRequest) {
      return res.status(404).json({
        success: false,
        message: "Blood request not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Blood request updated successfully.",
      request: updatedRequest,
    });
  } catch (error) {
    console.error("Update request error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update blood request.",
    });
  }
};

// GET /api/v1/requests
router.get("/", async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== "All") {
      const normalized = normalizeStatus(req.query.status);
      filter.status = normalized || req.query.status;
    }
    if (req.query.requesterId) {
      filter.requester = req.query.requesterId;
    }

    const requests = await BloodRequest.find(filter)
      .populate("requester", "fullName bloodType phoneNumber email role")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: requests.length,
      requests,
    });
  } catch (error) {
    console.error("Fetch requests error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load blood requests.",
    });
  }
});

// POST /api/v1/requests - Create post & notify Donors
router.post("/", async (req, res) => {
  try {
    const {
      requester,
      patientName,
      bloodType,
      unitsNeeded,
      hospitalName,
      location,
      contactNumber,
      urgency = "Normal",
      notes = "",
    } = req.body;

    if (
      !requester ||
      !patientName ||
      !bloodType ||
      !unitsNeeded ||
      !hospitalName ||
      !location ||
      !contactNumber
    ) {
      return res.status(400).json({
        success: false,
        message: "Please complete all required blood request fields.",
      });
    }

    const newRequest = await BloodRequest.create({
      requester,
      patientName: patientName.trim(),
      bloodType,
      unitsNeeded: Number(unitsNeeded),
      hospitalName: hospitalName.trim(),
      location: location.trim(),
      contactNumber: contactNumber.trim(),
      urgency,
      notes: notes.trim(),
      status: "Active",
    });

    const populated = await BloodRequest.findById(newRequest._id).populate(
      "requester",
      "fullName bloodType phoneNumber email role"
    );

    const donors = await DonorAccount.find({}, "_id bloodType").lean();
    if (donors.length > 0) {
      const notifDocs = donors
        .filter((d) => String(d._id) !== String(requester))
        .map((d) => ({
          recipient: d._id,
          senderId: String(requester),
          senderName: populated?.requester?.fullName || patientName.trim(),
          title:
            d.bloodType === bloodType
              ? `Urgent Match: ${bloodType} Blood Needed`
              : `New ${bloodType} Blood Request`,
          message: `${patientName.trim()} needs ${unitsNeeded} unit(s) at ${hospitalName.trim()} (${urgency}).`,
          type: "Request",
          relatedId: newRequest._id,
        }));

      if (notifDocs.length > 0) {
        await Notification.insertMany(notifDocs).catch(() => null);
      }
    }

    return res.status(201).json({
      success: true,
      message: "Blood request created successfully.",
      request: populated || newRequest,
    });
  } catch (error) {
    console.error("Create request error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create blood request.",
    });
  }
});

// POST /api/v1/requests/:id/comments - Save comment & notify post owner + previous commenters
router.post("/:id/comments", async (req, res) => {
  try {
    const {
      authorId,
      authorName,
      authorRole = "Member",
      bloodType = "Not specified",
      phoneNumber = "Not provided",
      email = "Not provided",
      text,
    } = req.body;

    if (!text || !text.trim()) {
      return res.status(400).json({
        success: false,
        message: "Comment text is required.",
      });
    }

    const bloodRequest = await BloodRequest.findById(req.params.id);
    if (!bloodRequest) {
      return res.status(404).json({
        success: false,
        message: "Blood request not found.",
      });
    }

    bloodRequest.comments.push({
      authorId: String(authorId || "user"),
      authorName: authorName || "Community Member",
      authorRole,
      bloodType,
      phoneNumber,
      email,
      text: text.trim(),
    });

    await bloodRequest.save();

    const recipientIds = new Set();
    const requesterId = String(bloodRequest.requester || "");
    if (requesterId && requesterId !== String(authorId || "")) {
      recipientIds.add(requesterId);
    }
    bloodRequest.comments.forEach((c) => {
      const cAuthor = String(c.authorId || "");
      if (cAuthor && cAuthor !== String(authorId || "")) {
        recipientIds.add(cAuthor);
      }
    });

    const validRecipients = Array.from(recipientIds).filter((id) =>
      mongoose.Types.ObjectId.isValid(id)
    );

    if (validRecipients.length > 0) {
      await Notification.insertMany(
        validRecipients.map((recipient) => ({
          recipient,
          senderId: String(authorId || ""),
          senderName: authorName || "Someone",
          title: `New Comment on ${bloodRequest.patientName}'s Post`,
          message: `${authorName || "Someone"}: "${text.trim()}"`,
          type: "Comment",
          relatedId: bloodRequest._id,
        }))
      ).catch(() => null);
    }

    return res.status(201).json({
      success: true,
      comments: bloodRequest.comments,
    });
  } catch (error) {
    console.error("Add comment error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to post comment.",
    });
  }
});

// PATCH /api/v1/requests/:id & PUT /api/v1/requests/:id
router.patch("/:id", handleUpdateRequest);
router.put("/:id", handleUpdateRequest);

// PUT /api/v1/requests/:id/status
router.put("/:id/status", async (req, res) => {
  try {
    const normalizedStatus = normalizeStatus(req.body.status);

    if (!normalizedStatus || !ALLOWED_STATUSES.includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        message: "Invalid request status.",
      });
    }

    const updatedRequest = await BloodRequest.findByIdAndUpdate(
      req.params.id,
      { status: normalizedStatus },
      { new: true, runValidators: true }
    ).populate("requester", "fullName bloodType phoneNumber email role");

    if (!updatedRequest) {
      return res.status(404).json({
        success: false,
        message: "Blood request not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Request status updated to ${normalizedStatus}.`,
      request: updatedRequest,
    });
  } catch (error) {
    console.error("Update request status error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update blood request status.",
    });
  }
});

// DELETE /api/v1/requests/:id
router.delete("/:id", async (req, res) => {
  try {
    const deletedRequest = await BloodRequest.findByIdAndDelete(req.params.id);

    if (!deletedRequest) {
      return res.status(404).json({
        success: false,
        message: "Blood request not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Blood request deleted successfully.",
    });
  } catch (error) {
    console.error("Delete request error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete blood request.",
    });
  }
});

module.exports = router;