import mongoose, { Schema } from "mongoose";

const inventoryAdjustmentSchema = new Schema(
	{
		orderId: {
			type: Schema.Types.ObjectId,
			ref: "OrderRequest",
			required: true
		},
		productId: {
			type: Schema.Types.ObjectId,
			ref: "Product",
			required: true
		},
		productSlug: { type: String, required: true, trim: true },
		quantity: { type: Number, required: true, min: 1 },
		status: {
			type: String,
			enum: ["committed", "released"],
			required: true,
			index: true
		}
	},
	{ timestamps: true }
);

inventoryAdjustmentSchema.index(
	{ orderId: 1, productId: 1 },
	{ unique: true }
);

export const InventoryAdjustment
	= mongoose.models.InventoryAdjustment
		|| mongoose.model("InventoryAdjustment", inventoryAdjustmentSchema);
