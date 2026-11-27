import type { Product } from "../src/types";
import { describe, expect, it } from "vitest";
import { sanitizeVisitList } from "../src/stores/visitList";

const product: Product = {
	id: "barra-70",
	slug: "barra-70",
	sku: "TOR-B70",
	name: { es: "Barra 70", en: "70 Bar" },
	shortDescription: { es: "Chocolate", en: "Chocolate" },
	description: { es: "Chocolate", en: "Chocolate" },
	price: 4.5,
	weight: "60 g",
	image: "/chocolate.jpg"
};

describe("visit-list storage validation", () => {
	it("rejects malformed entries and clamps quantities", () => {
		const items = sanitizeVisitList([
			{ productId: product.id, product, quantity: 120 },
			{ productId: "wrong-id", product, quantity: 1 },
			{ productId: product.id, product: { id: product.id }, quantity: 1 }
		]);

		expect(items).toEqual([
			{
				productId: product.id,
				product,
				quantity: 99
			}
		]);
	});

	it("deduplicates matching products without exceeding the list limit", () => {
		const items = sanitizeVisitList([
			{ productId: product.id, product, quantity: 2 },
			{ productId: product.id, product, quantity: 3 }
		]);

		expect(items).toHaveLength(1);
		expect(items[0]?.quantity).toBe(5);
	});
});
