import mongoose from "mongoose";

const rolePermissionSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    label: {
      type: String,
      required: true,
      trim: true,
    },
    permissions: {
      type: [String],
      default: [],
    },
    locked: {
      type: Boolean,
      default: false,
    },
    updatedByName: {
      type: String,
      default: "System",
      trim: true,
    },
  },
  { timestamps: true },
);

const RolePermission = mongoose.model("RolePermission", rolePermissionSchema);

export default RolePermission;
