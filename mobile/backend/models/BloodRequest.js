const mongoose = require("mongoose");

const commentSchema = new mongoose.Schema(
  {
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    authorRole: { type: String, default: "Member" },
    bloodType: { type: String, default: "Not specified" },
    phoneNumber: { type: String, default: "Not provided" },
    email: { type: String, default: "Not provided" },
    text: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

const bloodRequestSchema = new mongoose.Schema(
  {
    requester: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RequesterAccount",
      required: true,
    },
    patientName: {
      type: String,
      required: true,
      trim: true,
    },
    bloodType: {
      type: String,
      enum: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
      required: true,
    },
    unitsNeeded: {
      type: Number,
      required: true,
      min: 1,
    },
    hospitalName: {
      type: String,
      required: true,
      trim: true,
    },
    location: {
      type: String,
      required: true,
      trim: true,
    },
    contactNumber: {
      type: String,
      required: true,
      trim: true,
    },
    urgency: {
      type: String,
      enum: ["Normal", "Urgent", "Critical"],
      default: "Normal",
    },
    status: {
      type: String,
      enum: ["Active", "Pending", "Fulfilled", "Cancelled", "Closed"],
      default: "Active",
    },
    notes: {
      type: String,
      default: "",
      trim: true,
    },
    comments: {
      type: [commentSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model(
  "BloodRequest",
  bloodRequestSchema,
  "bloodrequests"
);