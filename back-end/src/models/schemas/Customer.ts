import type { Model } from "mongoose";
import type { ICustomer } from "../../types/entities/ICustomer.js";
import mongoose, { Schema } from "mongoose";
import { passwordPlugin } from "../plugins/password.js";

const customerSocialAccountSchema = new Schema(
	{
		provider: { type: String, required: true, trim: true },
		providerUserId: { type: String, required: true, trim: true },
		email: { type: String, trim: true, lowercase: true },
		connectedAt: { type: Date, default: Date.now }
	},
	{ _id: false }
);

const customerSchema: Schema<ICustomer> = new Schema(
	{
		name: { type: String, required: true, trim: true },
		email: {
			type: String,
			required: true,
			unique: true,
			lowercase: true,
			trim: true,
			index: true
		},
		password: { type: String, required: true, select: false },
		phone: { type: String, trim: true },
		city: { type: String, trim: true },
		country: {
			type: String,
			required: true,
			default: "EC",
			uppercase: true,
			trim: true
		},
		province: { type: String, trim: true },
		postalCode: { type: String, trim: true },
		address: { type: String, trim: true },
		preferredLocale: { type: String, default: "es", trim: true },
		emailVerifiedAt: { type: Date },
		emailVerificationTokenHash: { type: String, trim: true, index: true },
		emailVerificationExpiresAt: { type: Date },
		emailVerificationSentAt: { type: Date },
		passwordResetTokenHash: { type: String, trim: true, index: true },
		passwordResetExpiresAt: { type: Date },
		passwordResetSentAt: { type: Date },
		socialAccounts: { type: [customerSocialAccountSchema], default: [] },
		lastLoginAt: { type: Date },
		role: {
			type: String,
			enum: ["customer"],
			default: "customer",
			required: true,
			immutable: true
		},
		active: { type: Boolean, default: true, required: true, index: true },
		authVersion: { type: Number, default: 0, required: true, min: 0 }
	},
	{ timestamps: true }
);

customerSchema.index({
	"socialAccounts.provider": 1,
	"socialAccounts.providerUserId": 1
}, {
	unique: true,
	sparse: true
});

customerSchema.plugin(passwordPlugin);

export const Customer: Model<ICustomer>
	= mongoose.models.Customer || mongoose.model<ICustomer>("Customer", customerSchema);
