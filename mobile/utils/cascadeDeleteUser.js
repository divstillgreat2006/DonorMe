const mongoose = require("mongoose");
const {
  User,
  DonorAccount,
  RequesterAccount,
  AdminAccount,
} = require("../models/User");
const BloodRequest = require("../models/BloodRequest");
const Appointment = require("../models/Appointment");
const Notification = require("../models/Notification");

function isValidObjectId(val) {
  return typeof val === "string" && mongoose.Types.ObjectId.isValid(val);
}

async function cascadeDeleteUserAccount({ id, userId, email, role } = {}) {
  const rawId = String(userId || id || "").trim();
  const normalizedEmail = email ? String(email).trim().toLowerCase() : "";

  const accountModels = [
    { model: DonorAccount, roleName: "donor" },
    { model: RequesterAccount, roleName: "requester" },
    { model: AdminAccount, roleName: "admin" },
    { model: User, roleName: null },
  ];

  const matchedDocs = [];
  const idFilters = [];
  if (rawId) {
    idFilters.push({ _id: rawId });
    if (isValidObjectId(rawId)) {
      idFilters.push({ _id: new mongoose.Types.ObjectId(rawId) });
    }
  }

  for (const { model, roleName } of accountModels) {
    const clauses = [...idFilters];
    if (normalizedEmail) {
      clauses.push({ email: normalizedEmail });
    }
    if (clauses.length === 0) continue;

    const docs = await model.find({ $or: clauses }).lean();
    for (const doc of docs) {
      matchedDocs.push({
        _id: doc._id,
        email: doc.email,
        role: doc.role || roleName || role || null,
      });
    }
  }

  const resolvedEmail =
    normalizedEmail ||
    matchedDocs.find((d) => d.email)?.email?.toLowerCase() ||
    "";

  const idSet = new Set();
  if (rawId) idSet.add(rawId);
  for (const doc of matchedDocs) {
    if (doc._id) idSet.add(String(doc._id));
  }

  const relatedIds = [];
  for (const val of idSet) {
    relatedIds.push(val);
    if (isValidObjectId(val)) {
      relatedIds.push(new mongoose.Types.ObjectId(val));
    }
  }

  if (relatedIds.length > 0) {
    await Promise.all([
      BloodRequest.deleteMany({
        $or: [
          { requesterId: { $in: relatedIds } },
          { userId: { $in: relatedIds } },
        ],
      }),
      Appointment.deleteMany({
        $or: [
          { donorId: { $in: relatedIds } },
          { requesterId: { $in: relatedIds } },
          { userId: { $in: relatedIds } },
        ],
      }),
      Notification.deleteMany({
        $or: [
          { recipientId: { $in: relatedIds } },
          { senderId: { $in: relatedIds } },
        ],
      }),
    ]);
  }

  let deletedCount = 0;
  for (const { model } of accountModels) {
    const deleteClauses = [];
    if (relatedIds.length > 0) {
      deleteClauses.push({ _id: { $in: relatedIds } });
    }
    if (resolvedEmail) {
      deleteClauses.push({ email: resolvedEmail });
    }
    if (deleteClauses.length === 0) continue;

    const res = await model.deleteMany({ $or: deleteClauses });
    deletedCount += res?.deletedCount || 0;
  }

  return {
    deleted: deletedCount > 0 || matchedDocs.length > 0,
    deletedCount,
    userId: matchedDocs[0]?._id ? String(matchedDocs[0]._id) : rawId || null,
    email: resolvedEmail || null,
    role: matchedDocs[0]?.role || role || null,
  };
}

module.exports = { cascadeDeleteUserAccount };