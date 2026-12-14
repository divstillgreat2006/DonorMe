const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: function () {
        return this.role !== "admin";
      },
      default: function () {
        return this.role === "admin" ? "Admin" : "";
      },
      trim: true
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },

    password: {
      type: String,
      required: true
    },

    role: {
      type: String,
      enum: ["donor", "requester", "admin"],
      required: true
    },

    bloodType: {
      type: String,
      enum: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", null],
      default: null
    },

    phoneNumber: {
      type: String,
      required: function () {
        return this.role !== "admin";
      },
      default: function () {
        return this.role === "admin" ? "" : "";
      },
      trim: true
    },

    location: {
      type: String,
      default: "Zamboanga City",
      trim: true
    },

    lastDonationDate: {
      type: Date,
      default: null
    },

    isAvailable: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

// Naka-connect sa exact collections mo sa MongoDB Atlas (donorme database)
const DonorAccount = mongoose.model("DonorAccount", userSchema, "donoracc");
const RequesterAccount = mongoose.model("RequesterAccount", userSchema, "requesteracc");
const AdminAccount = mongoose.model("AdminAccount", userSchema, "admin");
const User = mongoose.model("User", userSchema);

function getModelByRole(role = "donor") {
  const normalizedRole = role.toLowerCase();
  if (normalizedRole === "requester") return RequesterAccount;
  if (normalizedRole === "admin") return AdminAccount;
  return DonorAccount;
}

module.exports = {
  User,
  DonorAccount,
  RequesterAccount,
  AdminAccount,
  getModelByRole
};