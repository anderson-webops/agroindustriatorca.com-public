import mongoose, { Schema } from "mongoose";

const contactMessageSchema = new Schema(
	{
		reference: { type: String, required: true, unique: true, index: true },
		name: { type: String, required: true, trim: true },
		email: { type: String, required: true, lowercase: true, trim: true, index: true },
		subject: { type: String, default: "Website contact", trim: true },
		message: { type: String, required: true, trim: true },
		locale: { type: String, default: "es" },
		status: { type: String, default: "new" },
		notificationSent: { type: Boolean, default: false },
		ipAddress: { type: String },
		userAgent: { type: String }
	},
	{ timestamps: true }
);

export const ContactMessage
	= mongoose.models.ContactMessage
		|| mongoose.model("ContactMessage", contactMessageSchema);
