const mongoose = require("mongoose");
const {
  DonorAccount,
  RequesterAccount,
  AdminAccount,
} = require("../models/User");

const getModelIfRegistered = (candidates = []) => {
  for (const name of candidates) {
    if (mongoose.models[name]) return mongoose.models[name];
  }
  return null;
};

const cascadeDeleteUserAccount = async ({ id, email } = {}) => {
  const cleanId = String(id || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();

  let targetAccount = null;
  let targetModel = null;

  const accountModels = [DonorAccount, RequesterAccount, AdminAccount];

  if (cleanId && mongoose.Types.ObjectId.isValid(cleanId)) {
    for (const Model of accountModels) {
      const found = await Model.findById(cleanId);
      if (found) {
        targetAccount = found;
        targetModel = Model;
        break;
      }
    }
  }

  if (!targetAccount && cleanEmail) {
    for (const Model of accountModels) {
      const found = await Model.findOne({ email: cleanEmail });
      if (found) {
        targetAccount = found;
        targetModel = Model;
        break;
      }
    }
  }

  if (!targetAccount && cleanId.includes("@")) {
    const idAsEmail = cleanId.toLowerCase();
    for (const Model of accountModels) {
      const found = await Model.findOne({ email: idAsEmail });
      if (found) {
        targetAccount = found;
        targetModel = Model;
        break;
      }
    }
  }

  const resolvedId = targetAccount ? String(targetAccount._id) : cleanId;
  const resolvedEmail = targetAccount
    ? String(targetAccount.email || "").trim().toLowerCase()
    : cleanEmail;

  if (!targetAccount && !resolvedEmail && !mongoose.Types.ObjectId.isValid(cleanId)) {
    return { deleted: false };
  }

  // 1. Delete account from its collection so email can be used again & login is blocked
  if (targetAccount && targetModel) {
    await targetModel.deleteOne({ _id: targetAccount._id });
  } else if (mongoose.Types.ObjectId.isValid(cleanId)) {
    await Promise.all(accountModels.map((M) => M.findByIdAndDelete(cleanId)));
  }

  if (resolvedEmail) {
    await Promise.all(
      accountModels.map((M) => M.deleteMany({ email: resolvedEmail }))
    );
  }

  // 2. Build filter conditions for linked records
  const idOrEmailConditions = [];
  if (mongoose.Types.ObjectId.isValid(resolvedId)) {
    const oid = new mongoose.Types.ObjectId(resolvedId);
    idOrEmailConditions.push(
      { requester: oid },
      { donor: oid },
      { userId: oid },
      { senderId: oid },
      { recipientId: oid },
      { recipient: oid }
    );
  }
  if (resolvedId) {
    idOrEmailConditions.push(
      { requester: resolvedId },
      { requesterId: resolvedId },
      { donor: resolvedId },
      { donorId: resolvedId },
      { userId: resolvedId },
      { senderId: resolvedId },
      { recipientId: resolvedId },
      { recipient: resolvedId }
    );
  }
  if (resolvedEmail) {
    idOrEmailConditions.push(
      { email: resolvedEmail },
      { donorEmail: resolvedEmail },
      { requesterEmail: resolvedEmail }
    );
  }

  const BloodRequestModel = getModelIfRegistered([
    "BloodRequest",
    "Request",
    "BloodRequests",
  ]);
  const AppointmentModel = getModelIfRegistered([
    "Appointment",
    "Appointments",
  ]);
  const MessageModel = getModelIfRegistered(["Message", "Messages"]);
  const NotificationModel = getModelIfRegistered([
    "Notification",
    "Notifications",
  ]);

  if (idOrEmailConditions.length > 0) {
    const cleanupTasks = [];
    if (BloodRequestModel) {
      cleanupTasks.push(
        BloodRequestModel.deleteMany({ $or: idOrEmailConditions })
      );
      if (resolvedId) {
        cleanupTasks.push(
          BloodRequestModel.updateMany(
            {},
            { $pull: { comments: { authorId: resolvedId } } }
          )
        );
      }
    }
    if (AppointmentModel) {
      cleanupTasks.push(
        AppointmentModel.deleteMany({ $or: idOrEmailConditions })
      );
    }
    if (MessageModel) {
      cleanupTasks.push(MessageModel.deleteMany({ $or: idOrEmailConditions }));
    }
    if (NotificationModel) {
      cleanupTasks.push(
        NotificationModel.deleteMany({ $or: idOrEmailConditions })
      );
    }
    await Promise.all(cleanupTasks);
  }

  return {
    deleted: true,
    deletedId: resolvedId,
    deletedEmail: resolvedEmail,
  };
};

module.exports = { cascadeDeleteUserAccount };