import mongoose, { Schema } from "mongoose";

const adminAuditEventSchema = new Schema(
	{
		actorAdminId: {
			type: Schema.Types.ObjectId,
			ref: "Admin",
			index: true
		},
		action: { type: String, required: true, trim: true, index: true },
		targetType: { type: String, required: true, trim: true },
		targetId: { type: String, trim: true },
		ipAddress: { type: String, trim: true },
		userAgent: { type: String, trim: true },
		metadata: { type: Schema.Types.Mixed }
	},
	{
		timestamps: { createdAt: true, updatedAt: false }
	}
);

adminAuditEventSchema.index({ createdAt: -1 });

export const AdminAuditEvent
	= mongoose.models.AdminAuditEvent
		|| mongoose.model("AdminAuditEvent", adminAuditEventSchema);
