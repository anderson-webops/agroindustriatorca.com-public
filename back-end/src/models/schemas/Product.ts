import mongoose, { Schema } from "mongoose";

const localizedStringSchema = new Schema(
	{
		es: { type: String, required: true, trim: true },
		en: { type: String, required: true, trim: true }
	},
	{ _id: false }
);

const inventoryReservationSchema = new Schema(
	{
		expiresAt: { type: Date, required: true },
		orderId: { type: String, required: true, trim: true },
		quantity: { type: Number, required: true, min: 1 }
	},
	{ _id: false }
);

const productSchema = new Schema(
	{
		slug: { type: String, required: true, unique: true, trim: true, index: true },
		sku: { type: String, required: true, unique: true, trim: true, index: true },
		name: { type: localizedStringSchema, required: true },
		shortDescription: { type: localizedStringSchema, required: true },
		description: { type: localizedStringSchema, required: true },
		price: { type: Number, required: true, min: 0 },
		currency: { type: String, required: true, default: "USD" },
		weight: { type: String, required: true, trim: true },
		images: { type: [String], default: [] },
		collectionKey: {
			type: String,
			required: true,
			enum: ["bars", "pantry", "gifts"],
			default: "bars",
			index: true
		},
		origin: { type: String, trim: true },
		tastingNotes: { type: [String], default: [] },
		badges: { type: [String], default: [] },
		featured: { type: Boolean, default: false },
		status: {
			type: String,
			required: true,
			enum: ["draft", "active", "archived"],
			default: "active",
			index: true
		},
		trackInventory: { type: Boolean, default: true },
		inventoryQuantity: { type: Number, required: true, min: 0, default: 0 },
		allowBackorder: { type: Boolean, default: false },
		lowStockThreshold: { type: Number, required: true, min: 0, default: 5 },
		taxCode: { type: String, trim: true },
		sortOrder: { type: Number, default: 0 },
		inventoryReservations: {
			type: [inventoryReservationSchema],
			default: [],
			select: false
		}
	},
	{ timestamps: true }
);

productSchema.index({ "inventoryReservations.expiresAt": 1 });

export const Product
	= mongoose.models.Product || mongoose.model("Product", productSchema);
