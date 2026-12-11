const express = require("express");
const Appointment = require("../models/Appointment");
const BloodRequest = require("../models/BloodRequest");
const Notification = require("../models/Notification");

const router = express.Router();

// POST /api/v1/appointments/respond - Mag-respond ang donor at gumawa ng appointment
router.post("/respond", async (req, res) => {
  try {
    const {
      bloodRequestId,
      donorId,
      donorName = "A compatible donor",
      appointmentDate,
      notes = "",
    } = req.body;

    if (!bloodRequestId || !donorId || !appointmentDate) {
      return res.status(400).json({
        success: false,
        message: "bloodRequestId, donorId, and appointmentDate are required.",
      });
    }

    const bloodRequest = await BloodRequest.findById(bloodRequestId);
    if (!bloodRequest) {
      return res.status(404).json({
        success: false,
        message: "Blood request not found.",
      });
    }

    if (bloodRequest.status !== "Active") {
      return res.status(400).json({
        success: false,
        message: "This blood request is no longer active.",
      });
    }

    // Iwasan ang duplicate pending/confirmed appointment ng parehong donor sa parehong request
    const existingAppointment = await Appointment.findOne({
      bloodRequest: bloodRequest._id,
      donor: donorId,
      status: { $in: ["Pending", "Confirmed"] },
    });

    if (existingAppointment) {
      return res.status(409).json({
        success: false,
        message: "You have already responded to this blood request.",
      });
    }

    const newAppointment = await Appointment.create({
      bloodRequest: bloodRequest._id,
      donor: donorId,
      requester: bloodRequest.requester,
      appointmentDate: new Date(appointmentDate),
      location: `${bloodRequest.hospitalName}, ${bloodRequest.location}`,
      status: "Pending",
      notes: notes.trim(),
    });

    // Gumawa ng notification para sa requester
    await Notification.create({
      recipient: bloodRequest.requester,
      title: "New Donor Response",
      message: `${donorName} responded to your ${bloodRequest.bloodType} blood request for ${bloodRequest.patientName}.`,
      type: "Response",
      relatedId: newAppointment._id,
    });

    return res.status(201).json({
      success: true,
      message: "Donor response submitted and appointment scheduled.",
      appointment: newAppointment,
    });
  } catch (error) {
    console.error("Appointment respond error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to submit donor response.",
    });
  }
});

// GET /api/v1/appointments - Kunin ang appointments ng donor o requester (?userId=...)
router.get("/", async (req, res) => {
  try {
    const filter = {};

    if (req.query.userId) {
      filter.$or = [{ donor: req.query.userId }, { requester: req.query.userId }];
    }

    const appointments = await Appointment.find(filter)
      .populate("bloodRequest")
      .sort({ appointmentDate: 1 });

    return res.status(200).json({
      success: true,
      count: appointments.length,
      appointments,
    });
  } catch (error) {
    console.error("Fetch appointments error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load appointments.",
    });
  }
});

// PUT /api/v1/appointments/:id/status - I-update ang status ('Confirmed', 'Completed', 'Cancelled')
router.put("/:id/status", async (req, res) => {
  try {
    const { status } = req.body;
    const allowedStatuses = ["Pending", "Confirmed", "Completed", "Cancelled"];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid appointment status.",
      });
    }

    const appointment = await Appointment.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    ).populate("bloodRequest");

    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: "Appointment not found.",
      });
    }

    // I-notify ang donor tungkol sa update ng appointment
    await Notification.create({
      recipient: appointment.donor,
      title: "Appointment Update",
      message: `Your donation appointment status is now ${status}.`,
      type: "Appointment",
      relatedId: appointment._id,
    });

    return res.status(200).json({
      success: true,
      message: `Appointment marked as ${status}.`,
      appointment,
    });
  } catch (error) {
    console.error("Update appointment status error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update appointment status.",
    });
  }
});

module.exports = router;