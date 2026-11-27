import { appConfig } from "../config/env.js";
import { defaultProductSeeds } from "../data/defaultProducts.js";
import { Product } from "../models/schemas/Product.js";

const legacyProductCopyPatches = [
	{
		slug: "barra-naranja",
		field: "name.es",
		from: "Chocolate con Naranja Confít",
		to: "Chocolate con Naranja Confitada"
	}
] as const;

const defaultCollectionBySlug = new Map(
	defaultProductSeeds.map(product => [product.slug, product.collection])
);

async function repairLegacyProductData(): Promise<void> {
	await Promise.all(
		[
			...legacyProductCopyPatches.map(patch =>
				Product.updateOne(
					{
						slug: patch.slug,
						[patch.field]: patch.from
					},
					{
						$set: {
							[patch.field]: patch.to
						}
					}
				)
			),
			...Array.from(defaultCollectionBySlug, ([slug, collection]) =>
				Product.updateOne(
					{
						slug,
						$or: [
							{ collectionKey: { $exists: false } },
							{ collectionKey: null },
							{ collectionKey: "" }
						]
					},
					{
						$set: {
							collectionKey: collection
						}
					}
				))
		]
	);
}

export async function ensureSeedProducts(): Promise<void> {
	if (!appConfig.seedDefaultProducts) return;

	const productCount = await Product.countDocuments();
	if (productCount > 0) {
		await repairLegacyProductData();
		return;
	}

	await Product.insertMany(
		defaultProductSeeds.map((product, index) => {
			const { collection, ...seedProduct } = product;

			return {
				...seedProduct,
				collectionKey: collection,
				status: "active",
				featured: product.featured ?? index < 3,
				trackInventory: true,
				allowBackorder: false,
				lowStockThreshold: 5,
				currency: appConfig.storeCurrency,
				sortOrder: index,
				inventoryQuantity: product.inventoryQuantity ?? 20
			};
		})
	);
}
