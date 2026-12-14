const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const {
  DonorAccount,
  RequesterAccount,
  AdminAccount,
  getModelByRole
} = require("../models/User");
const { cascadeDeleteUserAccount } = require("../utils/cascadeDeleteUser");

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "donorme_secret_key_2026";

const normalizeDigits = (val = "") => String(val).replace(/\D/g, "");

// POST /api/v1/auth/register
router.post("/register", async (req, res) => {
  try {
    const {
      fullName,
      email,
      phoneNumber,
      password,
      bloodType,
      role = "donor"
    } = req.body;

    const normalizedRole = String(role || "donor").toLowerCase();
    const isAdminSignup = normalizedRole === "admin";

    if (isAdminSignup) {
      if (!email || !password) {
        return res.status(400).json({
          success: false,
          message: "Please enter your email and password."
        });
      }
    } else if (!fullName || !email || !phoneNumber || !password || !bloodType) {
      return res.status(400).json({
        success: false,
        message: "Please complete all registration fields."
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters."
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // I-check kung registered na ang email sa kahit aling collection
    const [existingDonor, existingRequester, existingAdmin] = await Promise.all([
      DonorAccount.findOne({ email: normalizedEmail }),
      RequesterAccount.findOne({ email: normalizedEmail }),
      AdminAccount.findOne({ email: normalizedEmail })
    ]);

    if (existingDonor || existingRequester || existingAdmin) {
      return res.status(409).json({
        success: false,
        message: "Email is already registered."
      });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const AccountModel = getModelByRole(normalizedRole);
    const createPayload = isAdminSignup
      ? {
          fullName: (fullName && fullName.trim()) || "Admin",
          email: normalizedEmail,
          phoneNumber: (phoneNumber && phoneNumber.trim()) || "",
          password: hashedPassword,
          bloodType: null,
          role: "admin"
        }
      : {
          fullName: fullName.trim(),
          email: normalizedEmail,
          phoneNumber: phoneNumber.trim(),
          password: hashedPassword,
          bloodType,
          role: normalizedRole
        };

    const newAccount = await AccountModel.create(createPayload);

    const token = jwt.sign(
      { id: newAccount._id, role: newAccount.role, email: newAccount.email },
      JWT_SECRET,
      { expiresIn: "7d" }
    );

    return res.status(201).json({
      success: true,
      message: "Account created successfully.",
      token,
      user: {
        id: newAccount._id,
        fullName: newAccount.fullName,
        email: newAccount.email,
        phoneNumber: newAccount.phoneNumber,
        bloodType: newAccount.bloodType,
        role: newAccount.role
      }
    });
  } catch (error) {
    console.error("Registration error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error during registration."
    });
  }
});

// POST /api/v1/auth/login
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please enter your email and password."
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Hanapin ang account sa donoracc, requesteracc, o admin
    let account = await DonorAccount.findOne({ email: normalizedEmail });
    if (!account) account = await RequesterAccount.findOne({ email: normalizedEmail });
    if (!account) account = await AdminAccount.findOne({ email: normalizedEmail });

    if (!account) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password."
      });
    }

    const isMatch = await bcrypt.compare(password, account.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password."
      });
    }

    const token = jwt.sign(
      { id: account._id, role: account.role, email: account.email },
      JWT_SECRET,
      { expiresIn: "7d" }
    );

    return res.status(200).json({
      success: true,
      message: "Login successful.",
      token,
      user: {
        id: account._id,
        fullName: account.fullName,
        email: account.email,
        phoneNumber: account.phoneNumber,
        bloodType: account.bloodType,
        role: account.role
      }
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error during login."
    });
  }
});

// POST /api/v1/auth/forgot-password
router.post("/forgot-password", async (req, res) => {
  try {
    const { email, newPassword } = req.body;

    if (!email || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Please enter your email and new password."
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: "New password must be at least 8 characters."
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    let account = await DonorAccount.findOne({ email: normalizedEmail });
    if (!account) account = await RequesterAccount.findOne({ email: normalizedEmail });
    if (!account) account = await AdminAccount.findOne({ email: normalizedEmail });

    if (!account) {
      return res.status(404).json({
        success: false,
        message: "No account found with that email address."
      });
    }

    const salt = await bcrypt.genSalt(10);
    account.password = await bcrypt.hash(newPassword, salt);
    await account.save();

    return res.status(200).json({
      success: true,
      message: "Password reset successful. You can now log in with your new password."
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while resetting password."
    });
  }
});

// GET /api/v1/auth/users - List all registered accounts for Admin & search sync
router.get("/users", async (req, res) => {
  try {
    const [donors, requesters, admins] = await Promise.all([
      DonorAccount.find({}, "-password").lean(),
      RequesterAccount.find({}, "-password").lean(),
      AdminAccount.find({}, "-password").lean(),
    ]);

    const users = [
      ...donors.map((u) => ({ ...u, id: u._id, role: "donor" })),
      ...requesters.map((u) => ({ ...u, id: u._id, role: "requester" })),
      ...admins.map((u) => ({ ...u, id: u._id, role: "admin" })),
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

// DELETE /api/v1/auth/users/:id - Permanently remove user account & linked app records
router.delete("/users/:id", async (req, res) => {
  try {
    const email = req.query.email || req.body?.email || "";
    const result = await cascadeDeleteUserAccount({
      id: req.params.id,
      email,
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
    });
  } catch (error) {
    console.error("Delete user error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to remove user account.",
    });
  }
});

module.exports = router;