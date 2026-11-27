// src/models/schemas/Admin.ts

import type { Model } from "mongoose";
import type { IAdmin } from "../../types/entities/IAdmin.js";
import mongoose, { Schema } from "mongoose";
import { passwordPlugin } from "../plugins/password.js";

/**
 * Create Mongoose Schema for Admin
 */
const adminSchema: Schema<IAdmin> = new Schema(
	{
		name: { type: String, required: true, trim: true },
		email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
		password: { type: String, required: true, select: false },
		role: {
			type: String,
			enum: ["admin"],
			default: "admin",
			required: true,
			immutable: true
		},
		active: { type: Boolean, default: true, required: true, index: true },
		authVersion: { type: Number, default: 0, required: true, min: 0 }
	},
	{ timestamps: true }
);

/**
 * Create and handle password hashing, comparison, and removal from JSON responses
 */
adminSchema.plugin(passwordPlugin);

/**
 * Create and export Admin model
 */
export const Admin: Model<IAdmin> = mongoose.model<IAdmin>("Admin", adminSchema);
