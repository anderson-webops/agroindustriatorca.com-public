import mongoose, { Schema } from "mongoose";

const orderItemSchema = new Schema(
	{
		productId: { type: String, required: true },
		sku: { type: String, required: true },
		name: { type: String, required: true },
		quantity: { type: Number, required: true, min: 1 },
		unitPrice: { type: Number, required: true, min: 0 },
		lineTotal: { type: Number, required: true, min: 0 },
		weight: { type: String }
	},
	{ _id: false }
);

const customerSchema = new Schema(
	{
		name: { type: String, required: true, trim: true },
		email: { type: String, required: true, lowercase: true, trim: true },
		phone: { type: String, required: true, trim: true },
		city: { type: String, required: true, trim: true },
		country: { type: String, required: true, trim: true, uppercase: true },
		province: { type: String, trim: true },
		postalCode: { type: String, trim: true },
		address: { type: String, trim: true },
		billingName: { type: String, trim: true },
		billingDocumentType: {
			type: String,
			enum: ["cedula", "ruc", "passport"]
		},
		billingDocumentNumber: { type: String, trim: true },
		deliveryMethod: {
			type: String,
			required: true,
			enum: ["delivery", "pickup"],
			default: "delivery"
		}
	},
	{ _id: false }
);

const orderRequestSchema = new Schema(
	{
		reference: { type: String, required: true, unique: true, index: true },
		accountId: {
			type: Schema.Types.ObjectId,
			ref: "Customer",
			index: true,
			sparse: true
		},
		customer: { type: customerSchema, required: true },
		items: { type: [orderItemSchema], required: true, default: [] },
		subtotal: { type: Number, required: true, min: 0 },
		shippingAmount: { type: Number, required: true, min: 0, default: 0 },
		taxAmount: { type: Number, required: true, min: 0, default: 0 },
		totalAmount: { type: Number, required: true, min: 0, default: 0 },
		currency: { type: String, required: true, default: "USD" },
		note: { type: String, trim: true },
		locale: { type: String, default: "es" },
		status: { type: String, default: "new" },
		paymentStatus: { type: String, default: "unpaid" },
		fulfillmentStatus: { type: String, default: "pending" },
		checkoutMode: { type: String, default: "manual" },
		checkoutSessionId: { type: String, index: true, sparse: true },
		checkoutStatusToken: {
			type: String,
			index: true,
			sparse: true,
			unique: true
		},
		checkoutUrl: { type: String },
		paymentProvider: { type: String, default: "manual" },
		paymentIntentId: { type: String, index: true, sparse: true },
		shippingLabel: { type: String },
		taxLabel: { type: String },
		webhookEvents: { type: [String], default: [] },
		inventoryReservationStatus: {
			type: String,
			enum: [
				"none",
				"reserving",
				"reserved",
				"committing",
				"committed",
				"releasing",
				"released"
			],
			default: "none",
			index: true
		},
		inventoryReservationExpiresAt: { type: Date, index: true },
		inventoryAdjustedAt: { type: Date },
		paidAt: { type: Date },
		invoiceStatus: {
			type: String,
			enum: ["not_required", "pending", "issued", "failed"],
			default: "not_required"
		},
		invoiceProvider: { type: String },
		invoiceNumber: { type: String, trim: true },
		invoiceAuthorization: { type: String, trim: true },
		invoiceIssuedAt: { type: Date },
		notificationSent: { type: Boolean, default: false },
		notificationClaimedAt: { type: Date, select: false },
		source: { type: String, default: "website" },
		ipAddress: { type: String },
		userAgent: { type: String }
	},
	{ timestamps: true }
);

orderRequestSchema.index({
	inventoryReservationStatus: 1,
	inventoryReservationExpiresAt: 1
});

export const OrderRequest
	= mongoose.models.OrderRequest
		|| mongoose.model("OrderRequest", orderRequestSchema);
