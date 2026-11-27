import { describe, expect, it } from "vitest";
import { calculateQuote } from "./quote.js";

const baseProduct = {
	id: "barra-70",
	name: "Barra de Chocolate 70% Cacao",
	price: 5.5,
	quantity: 2,
	trackInventory: true,
	inventoryQuantity: 10,
	allowBackorder: false
};

const deliveryCustomer = {
	city: "Quevedo",
	country: "EC",
	deliveryMethod: "delivery" as const
};

describe("calculateQuote", () => {
	it("calculates local delivery with the default store currency", () => {
		const quote = calculateQuote([baseProduct], deliveryCustomer);

		expect(quote).toEqual({
			subtotal: 11,
			shippingAmount: 3.5,
			taxAmount: 0,
			totalAmount: 14.5,
			currency: "USD",
			shippingLabel: "Shipping",
			taxLabel: "Estimated tax"
		});
	});

	it("does not charge shipping for pickup orders", () => {
		const quote = calculateQuote(
			[baseProduct],
			{
				...deliveryCustomer,
				deliveryMethod: "pickup"
			}
		);

		expect(quote.shippingAmount).toBe(0);
		expect(quote.shippingLabel).toBe("Pickup");
		expect(quote.totalAmount).toBe(11);
	});

	it("uses national and international rates outside local delivery cities", () => {
		const nationalQuote = calculateQuote(
			[baseProduct],
			{
				...deliveryCustomer,
				city: "Quito"
			}
		);
		const internationalQuote = calculateQuote(
			[baseProduct],
			{
				...deliveryCustomer,
				city: "Miami",
				country: "US"
			}
		);

		expect(nationalQuote.shippingAmount).toBe(6.5);
		expect(internationalQuote.shippingAmount).toBe(25);
	});

	it("applies free shipping at the configured threshold", () => {
		const quote = calculateQuote(
			[
				{
					...baseProduct,
					price: 25,
					quantity: 2
				}
			],
			{
				...deliveryCustomer,
				city: "Quito"
			}
		);

		expect(quote.subtotal).toBe(50);
		expect(quote.shippingAmount).toBe(0);
		expect(quote.shippingLabel).toBe("Free shipping");
		expect(quote.totalAmount).toBe(50);
	});

	it("rounds currency totals to cents", () => {
		const quote = calculateQuote(
			[
				{
					...baseProduct,
					price: 2.335,
					quantity: 3
				}
			],
			{
				...deliveryCustomer,
				deliveryMethod: "pickup"
			}
		);

		expect(quote.subtotal).toBe(7);
		expect(quote.totalAmount).toBe(7);
	});

	it("blocks orders that exceed tracked inventory without backorder", () => {
		expect(
			() =>
				calculateQuote(
					[
						{
							...baseProduct,
							quantity: 11
						}
					],
					deliveryCustomer
				)
		).toThrow(/Insufficient inventory for Barra de Chocolate 70% Cacao/);
	});

	it("allows orders beyond inventory when backorder is enabled", () => {
		const quote = calculateQuote(
			[
				{
					...baseProduct,
					quantity: 11,
					allowBackorder: true
				}
			],
			{
				...deliveryCustomer,
				deliveryMethod: "pickup"
			}
		);

		expect(quote.subtotal).toBe(60.5);
		expect(quote.totalAmount).toBe(60.5);
	});
});
