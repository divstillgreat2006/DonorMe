const mongoose = require("mongoose");
const User = require("../models/User");
const BloodRequest = require("../models/BloodRequest");
const Appointment = require("../models/Appointment");
const Notification = require("../models/Notification");

function getDonorAccountModel() {
  if (mongoose.models.DonorAccount) return mongoose.models.DonorAccount;
  return require("../models/DonorAccount");
}

async function cascadeDeleteUserAccount({ userId, email, role } = {}) {
  const DonorAccount = getDonorAccountModel();
  const targetUser = userId
    ? await User.findById(userId)
    : email
      ? await User.findOne({ email: String(email).trim().toLowerCase() })
      : null;

  const resolvedId = targetUser ? targetUser._id : userId;
  const resolvedEmail = targetUser?.email || (email ? String(email).trim().toLowerCase() : null);

  if (resolvedId) {
    await Promise.all([
      BloodRequest.deleteMany({ $or: [{ requesterId: resolvedId }, { userId: resolvedId }] }),
      Appointment.deleteMany({ $or: [{ donorId: resolvedId }, { requesterId: resolvedId }, { userId: resolvedId }] }),
      Notification.deleteMany({ $or: [{ recipientId: resolvedId }, { senderId: resolvedId }] }),
    ]);
  }

  if (resolvedEmail) {
    await DonorAccount.deleteMany({ email: resolvedEmail });
  }

  if (resolvedId) {
    await User.findByIdAndDelete(resolvedId);
  }

  return {
    deleted: Boolean(resolvedId || resolvedEmail),
    userId: resolvedId || null,
    email: resolvedEmail || null,
    role: targetUser?.role || role || null,
  };
}

module.exports = { cascadeDeleteUserAccount };