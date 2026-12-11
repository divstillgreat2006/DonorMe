const express = require("express");
const BloodRequest = require("../models/BloodRequest");

const router = express.Router();

// GET /api/v1/requests - Kunin ang mga blood requests (pwedeng i-filter sa ?status=Active o ?requesterId=...)
router.get("/", async (req, res) => {
  try {
    const filter = {};

    if (req.query.status) {
      filter.status = req.query.status;
    }

    if (req.query.requesterId) {
      filter.requester = req.query.requesterId;
    }

    const requests = await BloodRequest.find(filter).sort({ createdAt: -1 });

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

// POST /api/v1/requests - Gumawa ng bagong blood request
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
    });

    return res.status(201).json({
      success: true,
      message: "Blood request created successfully.",
      request: newRequest,
    });
  } catch (error) {
    console.error("Create request error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create blood request.",
    });
  }
});

// PUT /api/v1/requests/:id/status - I-update ang status ('Active', 'Fulfilled', 'Closed')
router.put("/:id/status", async (req, res) => {
  try {
    const { status } = req.body;
    const allowedStatuses = ["Active", "Fulfilled", "Closed"];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid request status.",
      });
    }

    const updatedRequest = await BloodRequest.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );

    if (!updatedRequest) {
      return res.status(404).json({
        success: false,
        message: "Blood request not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Request status updated to ${status}.`,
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

// DELETE /api/v1/requests/:id - Burahin ang blood request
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