const mongoose = require("mongoose");

const gpsPointSchema = new mongoose.Schema(
  {
    latitude: { type: Number },
    longitude: { type: Number },
    updatedAt: { type: String },
  },
  { _id: false }
);

const appointmentSchema = new mongoose.Schema(
  {
    bloodRequest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BloodRequest",
      required: true,
    },
    donor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "DonorAccount",
      required: true,
    },
    requester: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RequesterAccount",
      required: true,
    },
    appointmentDate: {
      type: Date,
      required: true,
    },
    location: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ["Pending", "Pending Admin", "Confirmed", "Completed", "Cancelled"],
      default: "Pending",
    },
    adminConfirmationStatus: {
      type: String,
      enum: ["none", "pending", "approved", "rejected"],
      default: "none",
    },
    notes: {
      type: String,
      default: "",
      trim: true,
    },
    donorLocation: {
      type: gpsPointSchema,
      default: null,
    },
    requesterLocation: {
      type: gpsPointSchema,
      default: null,
    },
    adminLocation: {
      type: gpsPointSchema,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model(
  "Appointment",
  appointmentSchema,
  "appointments"
);