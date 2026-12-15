const express = require("express");
const {
  DonorAccount,
  RequesterAccount,
  AdminAccount,
} = require("../models/User");
const { cascadeDeleteUserAccount } = require("../utils/cascadeDeleteUser");

const router = express.Router();

// GET /api/v1/users - Return all Donors, Requesters, and Admins from MongoDB Atlas
router.get("/", async (req, res) => {
  try {
    const [donors, requesters, admins] = await Promise.all([
      DonorAccount.find({}, "-password").lean(),
      RequesterAccount.find({}, "-password").lean(),
      AdminAccount.find({}, "-password").lean(),
    ]);

    const users = [
      ...donors.map((u) => ({
        ...u,
        id: String(u._id),
        role: "donor",
      })),
      ...requesters.map((u) => ({
        ...u,
        id: String(u._id),
        role: "requester",
      })),
      ...admins.map((u) => ({
        ...u,
        id: String(u._id),
        role: "admin",
      })),
    ];

    return res.status(200).json({
      success: true,
      count: users.length,
      users,
    });
  } catch (error) {
    console.error("Fetch users error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load registered users.",
    });
  }
});

// DELETE /api/v1/users/:id - Permanently remove user account & linked app records
router.delete("/:id", async (req, res) => {
  try {
    const email = req.query.email || req.body?.email || "";
    const role = req.query.role || req.body?.role || "";
    const result = await cascadeDeleteUserAccount({
      userId: req.params.id,
      id: req.params.id,
      email,
      role,
    });

    if (!result.deleted) {
      return res.status(404).json({
        success: false,
        message: "User account not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "User account and associated app records permanently removed.",
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    console.error("Delete user error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete user account.",
    });
  }
});

module.exports = router;