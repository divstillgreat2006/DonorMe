const express = require("express");
const Appointment = require("../models/Appointment");
const BloodRequest = require("../models/BloodRequest");
const Notification = require("../models/Notification");

const router = express.Router();

const isSameCalendarDay = (dateA, dateB) => {
  const a = new Date(dateA);
  const b = new Date(dateB);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return false;
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
};

const isPastScheduledDay = (appointmentDate) => {
  if (!appointmentDate) return false;
  const parsed = new Date(appointmentDate);
  if (Number.isNaN(parsed.getTime())) return false;
  const endOfDay = new Date(parsed);
  endOfDay.setHours(23, 59, 59, 999);
  return Date.now() > endOfDay.getTime();
};

const fulfillLinkedBloodRequest = async (appointment) => {
  if (!appointment) return null;
  const reqId =
    typeof appointment.bloodRequest === "object"
      ? appointment.bloodRequest?._id
      : appointment.bloodRequest;
  if (!reqId) return null;

  const updatedReq = await BloodRequest.findByIdAndUpdate(
    reqId,
    { $set: { status: "Fulfilled" } },
    { new: true }
  );

  if (updatedReq && typeof appointment.bloodRequest === "object") {
    appointment.bloodRequest.status = "Fulfilled";
  }

  return updatedReq;
};

// POST /api/v1/appointments/respond - Donor confirms donation -> enters queue as "Pending"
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

    const existingAppointment = await Appointment.findOne({
      bloodRequest: bloodRequest._id,
      donor: donorId,
      status: { $in: ["Pending", "Pending Admin", "Confirmed"] },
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

    await Notification.create({
      recipient: bloodRequest.requester,
      title: "New Donor Response",
      message: `${donorName} responded to your ${bloodRequest.bloodType} blood request for ${bloodRequest.patientName}.`,
      type: "Response",
      relatedId: newAppointment._id,
    }).catch(() => null);

    const populated = await Appointment.findById(newAppointment._id)
      .populate("bloodRequest")
      .populate("donor", "fullName bloodType phoneNumber email")
      .populate("requester", "fullName phoneNumber email");

    return res.status(201).json({
      success: true,
      message: "Donor response submitted and queued in appointments.",
      appointment: populated || newAppointment,
    });
  } catch (error) {
    console.error("Appointment respond error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to submit donor response.",
    });
  }
});

// GET /api/v1/appointments - Fetch appointments & auto-complete past confirmed sessions + fulfill post
router.get("/", async (req, res) => {
  try {
    const filter = { status: { $ne: "Cancelled" } };

    if (req.query.userId) {
      filter.$or = [{ donor: req.query.userId }, { requester: req.query.userId }];
    }

    if (req.query.status) {
      filter.status = req.query.status;
    }

    const appointments = await Appointment.find(filter)
      .populate("bloodRequest")
      .populate("donor", "fullName bloodType phoneNumber email")
      .populate("requester", "fullName phoneNumber email")
      .sort({ appointmentDate: 1 });

    for (const appt of appointments) {
      if (appt.status === "Confirmed" && isPastScheduledDay(appt.appointmentDate)) {
        appt.status = "Completed";
        await Appointment.findByIdAndUpdate(appt._id, {
          $set: { status: "Completed" },
        }).catch(() => null);
        await fulfillLinkedBloodRequest(appt).catch(() => null);
      } else if (
        appt.status === "Completed" &&
        appt.bloodRequest?.status &&
        appt.bloodRequest.status !== "Fulfilled"
      ) {
        await fulfillLinkedBloodRequest(appt).catch(() => null);
      }
    }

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

// PUT /api/v1/appointments/:id/status - Flow: Pending -> Pending Admin -> Confirmed -> Completed / Cancelled
router.put("/:id/status", async (req, res) => {
  try {
    const { status } = req.body;
    const allowedStatuses = [
      "Pending",
      "Pending Admin",
      "Confirmed",
      "Completed",
      "Cancelled",
    ];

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
    )
      .populate("bloodRequest")
      .populate("donor", "fullName bloodType phoneNumber email")
      .populate("requester", "fullName phoneNumber email");

    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: "Appointment not found.",
      });
    }

    // When Requester selects a donor (Pending -> Pending Admin), cancel other pending responses on the same request
    if (status === "Pending Admin" && appointment.bloodRequest?._id) {
      await Appointment.updateMany(
        {
          bloodRequest: appointment.bloodRequest._id,
          _id: { $ne: appointment._id },
          status: "Pending",
        },
        { $set: { status: "Cancelled" } }
      );
    }

    // Automatically mark the linked blood request as Fulfilled when appointment is Completed
    if (status === "Completed") {
      await fulfillLinkedBloodRequest(appointment).catch(() => null);
    }

    const donorUserId = appointment.donor?._id || appointment.donor;
    const requesterUserId = appointment.requester?._id || appointment.requester;
    const patientName = appointment.bloodRequest?.patientName || "the patient";

    if (donorUserId) {
      const statusMsg =
        status === "Pending Admin"
          ? "The requester selected you! Your appointment is now awaiting Admin confirmation."
          : status === "Confirmed"
          ? "Admin confirmed your appointment! It is now scheduled on your designated date."
          : status === "Completed"
          ? `Your donation session for ${patientName} is completed and the blood request is now Fulfilled.`
          : status === "Cancelled"
          ? "The requester declined your donation appointment request."
          : `Your donation appointment status is now ${status}.`;

      await Notification.create({
        recipient: donorUserId,
        title:
          status === "Cancelled"
            ? "Donation Appointment Declined"
            : "Appointment Update",
        message: statusMsg,
        type: "Appointment",
        relatedId: appointment._id,
      }).catch(() => null);
    }

    if (status === "Completed" && requesterUserId) {
      await Notification.create({
        recipient: requesterUserId,
        title: "Blood Request Fulfilled",
        message: `The scheduled donation session for ${patientName} has completed and your request is now marked Fulfilled.`,
        type: "Request",
        relatedId: appointment.bloodRequest?._id || appointment._id,
      }).catch(() => null);
    }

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

// PATCH /api/v1/appointments/:id/cancel - Decline / cancel appointment and notify donor
router.patch("/:id/cancel", async (req, res) => {
  try {
    const appointment = await Appointment.findById(req.params.id)
      .populate("bloodRequest")
      .populate("donor", "fullName bloodType phoneNumber email")
      .populate("requester", "fullName phoneNumber email");

    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: "Appointment not found.",
      });
    }

    const donorUserId = appointment.donor?._id || appointment.donor;
    const patientName = appointment.bloodRequest?.patientName || "the patient";

    await Appointment.findByIdAndDelete(req.params.id);

    if (donorUserId) {
      await Notification.create({
        recipient: donorUserId,
        title: "Donation Appointment Declined",
        message: `The requester declined your donation appointment request for ${patientName}.`,
        type: "Appointment",
        relatedId: appointment._id,
      }).catch(() => null);
    }

    return res.status(200).json({
      success: true,
      message: "Appointment declined and removed.",
      deletedId: req.params.id,
    });
  } catch (error) {
    console.error("Cancel/decline appointment error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to decline appointment.",
    });
  }
});

// DELETE /api/v1/appointments/:id - Remove declined appointment and notify donor
router.delete("/:id", async (req, res) => {
  try {
    const appointment = await Appointment.findById(req.params.id)
      .populate("bloodRequest")
      .populate("donor", "fullName bloodType phoneNumber email")
      .populate("requester", "fullName phoneNumber email");

    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: "Appointment not found.",
      });
    }

    const donorUserId = appointment.donor?._id || appointment.donor;
    const patientName = appointment.bloodRequest?.patientName || "the patient";

    await Appointment.findByIdAndDelete(req.params.id);

    if (donorUserId) {
      await Notification.create({
        recipient: donorUserId,
        title: "Donation Appointment Declined",
        message: `The requester declined your donation appointment request for ${patientName}.`,
        type: "Appointment",
        relatedId: appointment._id,
      }).catch(() => null);
    }

    return res.status(200).json({
      success: true,
      message: "Appointment deleted.",
      deletedId: req.params.id,
    });
  } catch (error) {
    console.error("Delete appointment error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete appointment.",
    });
  }
});

// PATCH /api/v1/appointments/:id/location - Live GPS update (ONLY allowed on the designated appointment date)
router.patch("/:id/location", async (req, res) => {
  try {
    const { role, latitude, longitude } = req.body;

    if (typeof latitude !== "number" || typeof longitude !== "number") {
      return res.status(400).json({
        success: false,
        message: "Valid latitude and longitude are required.",
      });
    }

    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: "Appointment not found.",
      });
    }

    if (!isSameCalendarDay(appointment.appointmentDate, new Date())) {
      return res.status(403).json({
        success: false,
        message: "Real-time GPS tracking is only active on the designated appointment date.",
      });
    }

    const normalizedRole = String(role || "").toLowerCase();
    const field =
      normalizedRole === "requester"
        ? "requesterLocation"
        : normalizedRole === "admin"
        ? "adminLocation"
        : "donorLocation";

    appointment[field] = {
      latitude,
      longitude,
      updatedAt: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    };

    await appointment.save();

    return res.status(200).json({
      success: true,
      appointment,
    });
  } catch (error) {
    console.error("Update appointment location error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update live location.",
    });
  }
});

module.exports = router;