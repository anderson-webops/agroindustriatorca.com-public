import { InventoryAdjustment } from "../models/schemas/InventoryAdjustment.js";
import { OrderRequest } from "../models/schemas/OrderRequest.js";
import { Product } from "../models/schemas/Product.js";

export const inventoryReservationDurationMs = 60 * 60 * 1000;
const reconciliationBatchSize = 100;
const maximumReservationsPerProduct = 1000;
const reservationCapacityPath
	= `inventoryReservations.${maximumReservationsPerProduct - 1}`;

export class InventoryUnavailableError extends Error {
	constructor(message = "Requested inventory is no longer available") {
		super(message);
		this.name = "InventoryUnavailableError";
	}
}

function aggregateItems(order: any): Array<{ productId: string; quantity: number }> {
	const quantities = new Map<string, number>();
	for (const item of order.items || []) {
		const productId = String(item.productId || "");
		const quantity = Number(item.quantity || 0);
		if (!productId || !Number.isSafeInteger(quantity) || quantity < 1) {
			throw new InventoryUnavailableError("Order contains an invalid inventory item");
		}
		quantities.set(productId, (quantities.get(productId) || 0) + quantity);
	}
	return [...quantities].map(([productId, quantity]) => ({
		productId,
		quantity
	}));
}

async function recordAdjustment(
	order: any,
	product: any,
	quantity: number,
	status: "committed" | "released"
): Promise<void> {
	await InventoryAdjustment.findOneAndUpdate(
		{ orderId: order._id, productId: product._id },
		{
			$set: {
				productSlug: product.slug,
				quantity,
				status
			},
			$setOnInsert: {
				orderId: order._id,
				productId: product._id
			}
		},
		{ upsert: true }
	);
}

async function productsWithReservation(orderId: string): Promise<any[]> {
	return Product.find({ "inventoryReservations.orderId": orderId })
		.select("+inventoryReservations");
}

async function releaseProductReservation(
	order: any,
	product: any
): Promise<void> {
	const orderId = String(order.id || order._id);
	const reservation = (product.inventoryReservations || []).find(
		(candidate: any) => candidate.orderId === orderId
	);
	if (!reservation) return;

	const quantity = Number(reservation.quantity);
	const result = await Product.updateOne(
		{
			_id: product._id,
			inventoryReservations: {
				$elemMatch: { orderId, quantity }
			}
		},
		{
			$inc: { inventoryQuantity: quantity },
			$pull: { inventoryReservations: { orderId } }
		}
	);
	if (result.modifiedCount === 1) {
		await recordAdjustment(order, product, quantity, "released");
	}
}

async function commitProductReservation(
	order: any,
	product: any
): Promise<void> {
	const orderId = String(order.id || order._id);
	const reservation = (product.inventoryReservations || []).find(
		(candidate: any) => candidate.orderId === orderId
	);
	if (!reservation) return;

	const quantity = Number(reservation.quantity);
	const result = await Product.updateOne(
		{
			_id: product._id,
			inventoryReservations: {
				$elemMatch: { orderId, quantity }
			}
		},
		{ $pull: { inventoryReservations: { orderId } } }
	);
	if (result.modifiedCount === 1) {
		await recordAdjustment(order, product, quantity, "committed");
	}
}

async function finishRelease(order: any): Promise<void> {
	for (const product of await productsWithReservation(String(order.id || order._id))) {
		await releaseProductReservation(order, product);
	}
	await OrderRequest.updateOne(
		{ _id: order._id, inventoryReservationStatus: "releasing" },
		{
			$set: { inventoryReservationStatus: "released" },
			$unset: { inventoryReservationExpiresAt: "" }
		}
	);
}

async function finishCommit(order: any): Promise<void> {
	for (const product of await productsWithReservation(String(order.id || order._id))) {
		await commitProductReservation(order, product);
	}
	await OrderRequest.updateOne(
		{ _id: order._id, inventoryReservationStatus: "committing" },
		{
			$set: {
				inventoryAdjustedAt: new Date(),
				inventoryReservationStatus: "committed"
			},
			$unset: { inventoryReservationExpiresAt: "" }
		}
	);
}

export async function reserveInventoryForOrder(
	orderInput: any,
	expiresAt = new Date(Date.now() + inventoryReservationDurationMs)
): Promise<Date> {
	let order = await OrderRequest.findById(orderInput._id);
	if (!order) throw new InventoryUnavailableError("Order no longer exists");
	if (["reserved", "committing", "committed"].includes(
		String(order.inventoryReservationStatus)
	)) {
		return order.inventoryReservationExpiresAt || expiresAt;
	}

	order = await OrderRequest.findOneAndUpdate(
		{
			_id: order._id,
			inventoryReservationStatus: {
				$in: [null, "none", "released"]
			},
			paymentStatus: { $ne: "paid" }
		},
		{
			$set: {
				inventoryReservationExpiresAt: expiresAt,
				inventoryReservationStatus: "reserving"
			}
		},
		{ returnDocument: "after" }
	);
	if (!order) {
		const currentOrder = await OrderRequest.findById(orderInput._id);
		if (
			currentOrder
			&& ["reserved", "committing", "committed"].includes(
				String(currentOrder.inventoryReservationStatus)
			)
		) {
			return currentOrder.inventoryReservationExpiresAt || expiresAt;
		}
		throw new InventoryUnavailableError(
			"Order inventory is already being updated"
		);
	}

	const orderId = String(order.id);
	try {
		for (const item of aggregateItems(order)) {
			const product = await Product.findOne({ slug: item.productId })
				.select("+inventoryReservations");
			if (!product) {
				throw new InventoryUnavailableError(
					`Product ${item.productId} is no longer available`
				);
			}
			if (!product.trackInventory || product.allowBackorder) continue;

			const existing = (product.inventoryReservations || []).some(
				(candidate: any) => candidate.orderId === orderId
			);
			if (existing) continue;

			const reserved = await Product.findOneAndUpdate(
				{
					"_id": product._id,
					"inventoryQuantity": { $gte: item.quantity },
					[reservationCapacityPath]: { $exists: false },
					"inventoryReservations.orderId": { $ne: orderId }
				},
				{
					$inc: { inventoryQuantity: -item.quantity },
					$push: {
						inventoryReservations: {
							expiresAt,
							orderId,
							quantity: item.quantity
						}
					}
				},
				{ returnDocument: "after" }
			);
			if (!reserved) {
				throw new InventoryUnavailableError(
					`Product ${item.productId} does not have enough inventory`
				);
			}
		}

		await OrderRequest.updateOne(
			{ _id: order._id, inventoryReservationStatus: "reserving" },
			{ $set: { inventoryReservationStatus: "reserved" } }
		);
		return expiresAt;
	}
	catch (error) {
		const releasing = await OrderRequest.findOneAndUpdate(
			{ _id: order._id, paymentStatus: { $ne: "paid" } },
			{ $set: { inventoryReservationStatus: "releasing" } },
			{ returnDocument: "after" }
		);
		if (releasing) await finishRelease(releasing);
		throw error;
	}
}

export async function releaseInventoryForOrder(orderInput: any): Promise<void> {
	let order = await OrderRequest.findById(orderInput._id);
	if (!order || order.paymentStatus === "paid") return;
	if (order.inventoryReservationStatus === "released") return;

	if (order.inventoryReservationStatus !== "releasing") {
		order = await OrderRequest.findOneAndUpdate(
			{
				_id: order._id,
				inventoryReservationStatus: {
					$in: ["reserving", "reserved"]
				},
				paymentStatus: { $ne: "paid" }
			},
			{ $set: { inventoryReservationStatus: "releasing" } },
			{ returnDocument: "after" }
		);
	}
	if (order) await finishRelease(order);
}

export async function markOrderPaidWithInventory(orderInput: any): Promise<any> {
	let order = await OrderRequest.findById(orderInput._id);
	if (!order) throw new InventoryUnavailableError("Order no longer exists");

	if (order.inventoryReservationStatus === "committed") return order;
	if (
		order.paymentStatus === "paid"
		&& order.inventoryAdjustedAt
		&& order.inventoryReservationStatus === "none"
	) {
		await OrderRequest.updateOne(
			{
				_id: order._id,
				inventoryReservationStatus: { $in: [null, "none"] }
			},
			{ $set: { inventoryReservationStatus: "committed" } }
		);
		return OrderRequest.findById(order._id);
	}
	if (["none", "released", "reserving"].includes(
		String(order.inventoryReservationStatus)
	)) {
		await reserveInventoryForOrder(order);
		order = await OrderRequest.findById(order._id);
	}
	if (!order) throw new InventoryUnavailableError("Order no longer exists");

	if (order.inventoryReservationStatus === "reserved") {
		const now = new Date();
		order = await OrderRequest.findOneAndUpdate(
			{
				_id: order._id,
				inventoryReservationStatus: "reserved",
				paymentStatus: { $ne: "paid" }
			},
			[
				{
					$set: {
						fulfillmentStatus: "processing",
						inventoryReservationStatus: "committing",
						invoiceProvider: {
							$ifNull: ["$invoiceProvider", "manual_sri"]
						},
						invoiceStatus: {
							$cond: [
								{ $eq: ["$invoiceStatus", "issued"] },
								"issued",
								"pending"
							]
						},
						paidAt: { $ifNull: ["$paidAt", now] },
						paymentStatus: "paid",
						status: "paid"
					}
				}
			],
			{ returnDocument: "after", updatePipeline: true }
		);
	}

	if (!order) order = await OrderRequest.findById(orderInput._id);
	if (
		!order
		|| order.paymentStatus !== "paid"
		|| !["committing", "committed"].includes(
			String(order.inventoryReservationStatus)
		)
	) {
		throw new InventoryUnavailableError(
			"Inventory could not be committed for this payment"
		);
	}
	if (order.inventoryReservationStatus === "committing") {
		await finishCommit(order);
	}
	return OrderRequest.findById(order._id);
}

export async function reconcileInventoryReservations(): Promise<void> {
	const committing = await OrderRequest.find({
		inventoryReservationStatus: "committing",
		paymentStatus: "paid"
	}).limit(reconciliationBatchSize);
	for (const order of committing) await finishCommit(order);

	const releasing = await OrderRequest.find({
		inventoryReservationStatus: "releasing",
		paymentStatus: { $ne: "paid" }
	}).limit(reconciliationBatchSize);
	for (const order of releasing) await finishRelease(order);

	const expired = await OrderRequest.find({
		inventoryReservationExpiresAt: { $lte: new Date() },
		inventoryReservationStatus: { $in: ["reserving", "reserved"] },
		paymentStatus: { $ne: "paid" }
	}).limit(reconciliationBatchSize);
	for (const order of expired) await releaseInventoryForOrder(order);

	const orphanedProducts = await Product.find({
		"inventoryReservations.expiresAt": { $lte: new Date() }
	})
		.select("+inventoryReservations")
		.limit(reconciliationBatchSize);
	for (const product of orphanedProducts) {
		const expiredReservations = (product.inventoryReservations || []).filter(
			(reservation: any) => reservation.expiresAt <= new Date()
		);
		for (const reservation of expiredReservations) {
			const order = await OrderRequest.findById(reservation.orderId);
			if (
				order
				&& order.paymentStatus === "paid"
			) {
				await commitProductReservation(order, product);
			}
			else {
				await releaseProductReservation(
					order || { _id: reservation.orderId, id: reservation.orderId },
					product
				);
			}
		}
	}
}
