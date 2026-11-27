import { beforeEach, describe, expect, it, vi } from "vitest";
import { appConfig } from "../config/env.js";
import { defaultProductSeeds } from "../data/defaultProducts.js";
import { Product } from "../models/schemas/Product.js";
import { ensureSeedProducts } from "./catalog.js";

const originalSeedDefaultProducts = appConfig.seedDefaultProducts;
const originalStoreCurrency = appConfig.storeCurrency;

describe("ensureSeedProducts", () => {
	beforeEach(() => {
		vi.restoreAllMocks();
		appConfig.seedDefaultProducts = originalSeedDefaultProducts;
		appConfig.storeCurrency = originalStoreCurrency;
	});

	it("repairs exact legacy Spanish copy and missing collections when products already exist", async () => {
		const countDocuments = vi
			.spyOn(Product, "countDocuments")
			.mockResolvedValue(1 as any);
		const updateOne = vi
			.spyOn(Product, "updateOne")
			.mockResolvedValue({ acknowledged: true } as any);
		const insertMany = vi
			.spyOn(Product, "insertMany")
			.mockResolvedValue([] as any);

		await ensureSeedProducts();

		expect(countDocuments).toHaveBeenCalledOnce();
		expect(updateOne).toHaveBeenCalledTimes(1 + defaultProductSeeds.length);
		expect(updateOne).toHaveBeenCalledWith(
			{
				"slug": "barra-naranja",
				"name.es": "Chocolate con Naranja Confít"
			},
			{
				$set: {
					"name.es": "Chocolate con Naranja Confitada"
				}
			}
		);
		expect(updateOne).toHaveBeenCalledWith(
			{
				slug: "gift-box",
				$or: [
					{ collectionKey: { $exists: false } },
					{ collectionKey: null },
					{ collectionKey: "" }
				]
			},
			{
				$set: {
					collectionKey: "gifts"
				}
			}
		);
		expect(updateOne).toHaveBeenCalledWith(
			{
				slug: "cacao-powder",
				$or: [
					{ collectionKey: { $exists: false } },
					{ collectionKey: null },
					{ collectionKey: "" }
				]
			},
			{
				$set: {
					collectionKey: "pantry"
				}
			}
		);
		expect(insertMany).not.toHaveBeenCalled();
	});

	it("seeds default products with production inventory defaults when the catalog is empty", async () => {
		const countDocuments = vi
			.spyOn(Product, "countDocuments")
			.mockResolvedValue(0 as any);
		const updateOne = vi
			.spyOn(Product, "updateOne")
			.mockResolvedValue({ acknowledged: true } as any);
		const insertMany = vi
			.spyOn(Product, "insertMany")
			.mockResolvedValue([] as any);

		appConfig.storeCurrency = "USD";

		await ensureSeedProducts();

		expect(countDocuments).toHaveBeenCalledOnce();
		expect(updateOne).not.toHaveBeenCalled();
		expect(insertMany).toHaveBeenCalledOnce();

		const seededProducts = insertMany.mock.calls[0]?.[0] as Array<{
			currency: string;
			featured: boolean;
			inventoryQuantity: number;
			allowBackorder: boolean;
			lowStockThreshold: number;
			sortOrder: number;
			status: string;
			trackInventory: boolean;
			collectionKey: string;
		}>;

		expect(seededProducts).toHaveLength(defaultProductSeeds.length);
		expect(seededProducts[0]).toMatchObject({
			status: "active",
			featured: true,
			trackInventory: true,
			allowBackorder: false,
			lowStockThreshold: 5,
			currency: "USD",
			collectionKey: "bars",
			sortOrder: 0
		});
		expect(seededProducts.at(-1)?.sortOrder).toBe(defaultProductSeeds.length - 1);
		expect(
			seededProducts.every(product => product.inventoryQuantity >= 0)
		).toBe(true);
	});

	it("does not touch catalog data when default product management is disabled", async () => {
		const countDocuments = vi
			.spyOn(Product, "countDocuments")
			.mockResolvedValue(1 as any);
		const updateOne = vi
			.spyOn(Product, "updateOne")
			.mockResolvedValue({ acknowledged: true } as any);
		const insertMany = vi
			.spyOn(Product, "insertMany")
			.mockResolvedValue([] as any);

		appConfig.seedDefaultProducts = false;

		await ensureSeedProducts();

		expect(countDocuments).not.toHaveBeenCalled();
		expect(updateOne).not.toHaveBeenCalled();
		expect(insertMany).not.toHaveBeenCalled();
	});
});
